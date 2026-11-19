"use server";
import { and, desc, eq, lte } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { TAGS } from "@/lib/content";
import { AiError, aiErrorMessage, generateGemini } from "@/lib/gemini";
import { isUuid } from "@/lib/ids";
import { audit, clientInfo, rateLimit, waitText } from "@/lib/security";
import { getSetting } from "@/lib/settings";
import { externalLinks, insertRelated, pickRelated, relatedSection } from "@/lib/seo-audit";
import { SourceError, fetchPublicRaw } from "@/lib/web-source";

type Result = { ok?: boolean; error?: string; message?: string };

export type MetaProposal = { oldTitle: string; oldExcerpt: string; title: string; excerpt: string; notes: string[] };
export type LinkCheck = { url: string; status: "ok" | "broken" | "unverified"; code: number | null; note: string };

const TITLE_MAX = 60;
const EXCERPT = [140, 158] as const;

async function loadPost(id: string) {
  if (!db) throw new Error("Database not connected.");
  if (!isUuid(id)) throw new Error("Unknown post.");
  const [post] = await db.select().from(schema.posts).where(eq(schema.posts.id, id));
  if (!post) throw new Error("That post no longer exists.");
  return post;
}

function refresh(slug: string) {
  updateTag(TAGS.posts);
  updateTag(`post:${slug}`);
  revalidatePath("/admin/seo");
}

function parseJson(text: string): Record<string, unknown> {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new AiError("The AI returned an unexpected format — please try again.");
  }
}

/** Plain-text start of the post, so the AI keeps the real meaning (no markdown noise). */
function bodyPreview(md: string) {
  return md
    .replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2500);
}

/* ───────── 1. AI title & meta description ───────── */

/** Asks Gemini for a better title (≤ 60) and meta description (140–158). Nothing is saved until applyMeta(). */
export async function proposeMeta(id: string): Promise<Result & { proposal?: MetaProposal }> {
  await requireAdmin();
  let post;
  try {
    post = await loadPost(id);
  } catch (err) {
    return { error: (err as Error).message };
  }

  const { ip } = await clientInfo();
  const limit = await rateLimit(`seo-ai:${ip}`, 30, 3600);
  if (!limit.ok) return { error: `AI limit reached — try again in ${waitText(limit.retryAfterSec)}.` };
  const key = await getSetting("ai.geminiKey");
  if (!key) return { error: "Add a Gemini API key in Settings → AI first." };

  const system = `You are an SEO editor for a personal developer blog. Rewrite the post's title and meta description for search results.
Rules:
- Title: at most ${TITLE_MAX} characters. Put the main topic first. Specific and clear — no clickbait, no ALL CAPS, no emoji, no quotes around it, no site name.
- Meta description: between ${EXCERPT[0]} and ${EXCERPT[1]} characters (count carefully). One or two plain sentences that say what the reader will learn.
- Keep the original meaning and language. Do NOT invent facts, numbers, versions, dates or claims that aren't in the post.
Return ONLY JSON: {"title": string, "excerpt": string}`;

  const ask = (feedback = "") =>
    generateGemini({
      apiKey: key,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Current title: ${post.title}\nCurrent meta description: ${post.excerpt || "(none)"}\nTags: ${post.tags.join(", ") || "(none)"}\n\nPost (start):\n"""\n${bodyPreview(post.content)}\n"""${feedback}`,
            },
          ],
        },
      ],
      // Headroom for models that "think" before answering (thinking tokens count toward the limit).
      config: { systemInstruction: system, temperature: 0.4, maxOutputTokens: 2048, responseMimeType: "application/json" },
      firstTokenMs: 10_000,
      totalMs: 40_000,
    });

  const clean = (s: unknown) =>
    String(s ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^["“'](.*)["”']$/, "$1");
  const problems = (t: string, e: string) => {
    const out: string[] = [];
    if (!t) out.push("the title is empty");
    else if (t.length > TITLE_MAX) out.push(`the title is ${t.length} characters (max ${TITLE_MAX})`);
    if (e.length < EXCERPT[0] || e.length > EXCERPT[1]) out.push(`the meta description is ${e.length} characters (needs ${EXCERPT[0]}–${EXCERPT[1]})`);
    return out;
  };

  try {
    let out = parseJson((await ask()).text);
    let title = clean(out.title);
    let excerpt = clean(out.excerpt);
    let issues = problems(title, excerpt);
    if (issues.length) {
      // One retry with exact feedback — models often miss character counts on the first try.
      out = parseJson((await ask(`\n\nYour previous answer was: ${JSON.stringify({ title, excerpt })}\nFix this: ${issues.join("; ")}.`)).text);
      const t2 = clean(out.title);
      const e2 = clean(out.excerpt);
      const issues2 = problems(t2, e2);
      if (t2 && issues2.length <= issues.length) [title, excerpt, issues] = [t2, e2, issues2];
    }
    if (!title || !excerpt) throw new AiError("The AI didn't return a title and description — please try again.");
    return {
      ok: true,
      proposal: {
        oldTitle: post.title,
        oldExcerpt: post.excerpt,
        title: title.slice(0, 120),
        excerpt: excerpt.slice(0, 300),
        notes: issues.map((i) => `Heads-up: ${i} — edit it before applying if you like.`),
      },
    };
  } catch (err) {
    return { error: aiErrorMessage(err) };
  }
}

/** Saves an (optionally edited) AI proposal. The slug is never changed, so links keep working. */
export async function applyMeta(id: string, title: string, excerpt: string): Promise<Result> {
  await requireAdmin();
  const t = String(title ?? "").replace(/\s+/g, " ").trim();
  const e = String(excerpt ?? "").replace(/\s+/g, " ").trim();
  if (!t) return { error: "The title can't be empty." };
  if (t.length > 120) return { error: "The title is too long (max 120 characters)." };
  if (e.length > 300) return { error: "The meta description is too long (max 300 characters)." };
  try {
    const post = await loadPost(id);
    await db!.update(schema.posts).set({ title: t, excerpt: e, updatedAt: new Date() }).where(eq(schema.posts.id, id));
    await audit("seo_meta_applied", true, post.slug);
    refresh(post.slug);
    return { ok: true };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/* ───────── 2. Related links ───────── */

/** Appends a "## Related reading" section with 2–3 published posts that share the most tags. */
export async function addRelatedLinks(id: string): Promise<Result & { added?: { title: string; slug: string }[] }> {
  await requireAdmin();
  try {
    const post = await loadPost(id);
    const published = await db!
      .select({ id: schema.posts.id, slug: schema.posts.slug, title: schema.posts.title, tags: schema.posts.tags, publishedAt: schema.posts.publishedAt })
      .from(schema.posts)
      .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))
      .orderBy(desc(schema.posts.publishedAt));
    const picked = pickRelated(post, published, 3);
    if (picked.length < 2) return { error: "You need at least 2 other published posts to link to." };
    const next = insertRelated(post.content, relatedSection(picked));
    if (next === null) return { error: "This post already has a “Related reading” section." };
    if (next.length > 100_000) return { error: "The post is too long to add more content." };
    await db!.update(schema.posts).set({ content: next, updatedAt: new Date() }).where(eq(schema.posts.id, id));
    await audit("seo_related_added", true, `${post.slug}: ${picked.map((p) => p.slug).join(", ")}`);
    refresh(post.slug);
    return { ok: true, added: picked.map((p) => ({ title: p.title, slug: p.slug })) };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/* ───────── 3. Outbound link check ───────── */

const BLOCKS_BOTS = new Set([401, 403, 405, 406, 429, 451, 999]);

async function checkOne(url: string): Promise<LinkCheck> {
  // fetchPublicRaw times out each hop at 8 s; this caps redirects + body reading too.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SourceError("The site didn't respond in time.")), 10_000);
  });
  try {
    const res = await Promise.race([fetchPublicRaw(url, { accept: "text/html,application/xhtml+xml,*/*;q=0.8", maxBytes: 16_000, timeoutMs: 8_000 }), timeout]).finally(() =>
      clearTimeout(timer),
    );
    const moved = new URL(res.url).toString() !== new URL(url).toString();
    return { url, status: "ok", code: null, note: moved ? `Redirects to ${res.url}` : "" };
  } catch (err) {
    const msg = err instanceof SourceError ? err.message : "Couldn't connect.";
    const code = Number(msg.match(/^HTTP (\d{3})$/)?.[1]) || null;
    if (code === 404 || code === 410) return { url, status: "broken", code, note: code === 404 ? "Page not found (404)" : "Page removed (410)" };
    if (code && BLOCKS_BOTS.has(code)) return { url, status: "unverified", code, note: `The site blocks automated checks (HTTP ${code}) — open it to be sure.` };
    if (code && code >= 500) return { url, status: "unverified", code, note: `Server error (HTTP ${code}) — may be temporary.` };
    if (code) return { url, status: "broken", code, note: `HTTP ${code}` };
    if (/couldn't find that website/i.test(msg)) return { url, status: "broken", code: null, note: "Domain doesn't exist any more." };
    if (/redirects/i.test(msg)) return { url, status: "unverified", code: null, note: "Too many redirects." };
    return { url, status: "unverified", code: null, note: msg };
  }
}

/** Checks up to 15 external https links in parallel (8 s each). Read-only — never changes the post. */
export async function checkOutboundLinks(id: string): Promise<Result & { results?: LinkCheck[]; total?: number }> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limit = await rateLimit(`seo-links:${ip}`, 60, 3600);
  if (!limit.ok) return { error: `Link-check limit reached — try again in ${waitText(limit.retryAfterSec)}.` };
  try {
    const post = await loadPost(id);
    const all = externalLinks(post.content, await getSetting("seo.siteUrl"));
    if (!all.length) return { ok: true, results: [], total: 0 };
    const results = await Promise.all(all.slice(0, 15).map(checkOne));
    return { ok: true, results, total: all.length };
  } catch (err) {
    return { error: (err as Error).message };
  }
}
