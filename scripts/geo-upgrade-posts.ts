/**
 * Brings existing blog posts up to the SEO/GEO structure new auto-blog posts get:
 *   - "## Key takeaways" (3–5 factual bullets) after the opening paragraph
 *   - "## FAQ" (3–4 "### Question?" + short answers) before "## Bottom line"
 *   - up to 2 links to related posts on the blog
 *   - a meta description (excerpt) of 140–160 characters
 * Nothing else changes: title, slug, every original paragraph, heading, link, image, code block, the
 * Sources section and photo credits are kept exactly. Every result is checked for that before it's saved;
 * a post that doesn't pass is skipped (and reported).
 *
 *   npm run geo:posts                 # dry run — writes the proposed versions to backups/geo-preview/
 *   npm run geo:posts -- --apply      # saves them (updatedAt = now)
 *   npm run geo:posts -- --slug a-b   # just one post
 *
 * Uses DATABASE_URL, SETTINGS_ENCRYPTION_KEY (for the Gemini key in Settings → AI) from .env.local.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const APPLY = process.argv.includes("--apply");
const ONLY = process.argv.includes("--slug") ? process.argv[process.argv.indexOf("--slug") + 1] : "";
const SKIP = new Set(["hello-world"]); // the hand-written intro post

type Row = { id: string; slug: string; title: string; excerpt: string; content: string; tags: string[] };

/** Body (what Gemini may extend) and tail (Sources + credits, kept byte-for-byte). */
function split(md: string) {
  const i = md.search(/^##\s+Sources?\b/im);
  return i < 0 ? { body: md.trim(), tail: "" } : { body: md.slice(0, i).trim(), tail: md.slice(i).trim() };
}

async function main() {
  const { db, schema } = await import("../src/db");
  const { and, eq, lte } = await import("drizzle-orm");
  const { getSetting } = await import("../src/lib/settings");
  const { generateGemini } = await import("../src/lib/gemini");
  const { extractFaq, extractTakeaways, plainText } = await import("../src/lib/post-seo");
  if (!db) throw new Error("No DATABASE_URL");
  const apiKey = await getSetting("ai.geminiKey");
  if (!apiKey) throw new Error("No Gemini key in Settings → AI");
  const siteUrl = ((await getSetting("seo.siteUrl")) || "https://sakebul.com").replace(/\/+$/, "");

  const all = (await db
    .select({ id: schema.posts.id, slug: schema.posts.slug, title: schema.posts.title, excerpt: schema.posts.excerpt, content: schema.posts.content, tags: schema.posts.tags })
    .from(schema.posts)
    .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))) as Row[];

  const todo = all.filter(
    (p) => !SKIP.has(p.slug) && (!ONLY || p.slug === ONLY) && !(/^##\s+key takeaways/im.test(p.content) && /^##\s+(faq|frequently)/im.test(p.content)),
  );
  console.log(`${APPLY ? "APPLY" : "DRY RUN"} · ${todo.length} of ${all.length} published posts to upgrade`);
  const out = "backups/geo-preview";
  mkdirSync(out, { recursive: true });

  const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9.+#-]+/).filter((w) => w.length > 2));
  const related = (p: Row) => {
    const want = words(`${p.title} ${p.tags.join(" ")}`);
    const tags = new Set(p.tags.map((t) => t.toLowerCase()));
    return all
      .filter((o) => o.id !== p.id && !SKIP.has(o.slug))
      .map((o) => ({ o, score: o.tags.filter((t) => tags.has(t.toLowerCase())).length * 3 + [...words(o.title)].filter((w) => want.has(w)).length }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map(({ o }) => ({ title: o.title, url: `${siteUrl}/blog/${o.slug}` }));
  };

  let ok = 0;
  const failed: string[] = [];
  for (const p of todo) {
    const { body, tail } = split(p.content);
    const rel = related(p);
    const relUrls = new Set(rel.map((r) => r.url));
    try {
      const { text } = await generateGemini({
        apiKey,
        contents: `TITLE: ${p.title}\nCURRENT EXCERPT: ${p.excerpt}\n\nRELATED POSTS (link 1–2 only where genuinely relevant, exact URL, descriptive anchor text):\n${
          rel.map((r) => `- ${r.title} — ${r.url}`).join("\n") || "(none)"
        }\n\n===== POST BODY (Markdown) =====\n\n${body}`,
        config: {
          temperature: 0.3,
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
          systemInstruction: `You improve an EXISTING, already-published blog post by Sakebul Islam for SEO and GEO (so search engines and AI assistants like ChatGPT, Perplexity, Gemini and Google AI Overviews can understand, quote and cite it).

You may ONLY make these changes:
1. Insert "## Key takeaways" right after the opening paragraph(s), before the first existing ## heading: 3–5 bullets, each one complete, self-contained sentence with a concrete fact taken from the post.
2. Insert "## FAQ" right before "## Bottom line" (or at the end if there is no Bottom line): 3–4 questions developers actually search for, each as "### <question>?" followed by a 2–3 sentence answer that stands alone. Answers use ONLY facts already in the post.
3. Add links to 1–2 RELATED POSTS where genuinely relevant: either turn an existing phrase into a link, or add ONE short sentence at the end of a relevant section. Use the exact URL.
4. Write a new excerpt: 140–160 characters, one plain sentence answering "what is this and why should I care", including the post's main topic keyword.

Everything else must stay EXACTLY as written: every existing heading, paragraph, sentence, list, link, image, italic credit line, code block and their order. Do not fix, reword, shorten or "improve" existing text. Do not add facts, numbers, dates, versions, opinions or links that are not already in the post (except the related-post links). No title heading, no Sources section.

Return ONLY JSON: {"excerpt": string, "content": string (the full Markdown body with your insertions)}`,
        },
        firstTokenMs: 15_000,
        totalMs: 120_000,
      });
      const res = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as { excerpt?: string; content?: string };
      const content = String(res.content ?? "").trim();
      const excerpt = String(res.excerpt ?? "").trim().replace(/\s+/g, " ");

      // ── checks: nothing original lost or changed ──
      const problems: string[] = [];
      const newPlain = plainText(content);
      const blocks = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
      for (const b of blocks) {
        if (/^```/.test(b)) {
          if (!content.includes(b)) problems.push(`code block changed: ${b.slice(0, 50)}`);
          continue;
        }
        const t = plainText(b);
        if (t && !newPlain.includes(t)) problems.push(`text changed/missing: “${t.slice(0, 70)}…”`);
      }
      for (const m of body.matchAll(/!\[[^\]]*\]\([^)]+\)/g)) if (!content.includes(m[0])) problems.push("image missing");
      const oldUrls = new Set([...body.matchAll(/\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1]));
      for (const u of oldUrls) if (!content.includes(u)) problems.push(`link missing: ${u}`);
      const newUrls = [...content.matchAll(/\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1]).filter((u) => !oldUrls.has(u));
      for (const u of newUrls) if (!relUrls.has(u)) problems.push(`unexpected new link: ${u}`);
      const takeaways = extractTakeaways(content);
      const faq = extractFaq(content);
      if (takeaways.length < 3) problems.push(`only ${takeaways.length} takeaways`);
      if (faq.length < 3) problems.push(`only ${faq.length} FAQ questions`);
      const finalExcerpt = excerpt.length >= 135 && excerpt.length <= 165 ? excerpt : p.excerpt;
      const finalContent = tail ? `${content}\n\n${tail}` : content;

      writeFileSync(`${out}/${p.slug}.md`, `<!-- excerpt (${finalExcerpt.length}c): ${finalExcerpt} -->\n<!-- ${problems.length ? "PROBLEMS: " + problems.join(" | ") : "checks passed"} -->\n\n${finalContent}\n`);
      if (problems.length) {
        failed.push(`${p.slug}: ${problems.slice(0, 3).join(" | ")}`);
        console.log(`✗ ${p.slug} — ${problems.length} problem(s): ${problems.slice(0, 2).join(" | ")}`);
        continue;
      }
      if (APPLY) {
        await db.update(schema.posts).set({ content: finalContent, excerpt: finalExcerpt, updatedAt: new Date() }).where(eq(schema.posts.id, p.id));
      }
      ok++;
      console.log(`✓ ${p.slug} — ${takeaways.length} takeaways, ${faq.length} FAQ, ${newUrls.length} internal link(s), excerpt ${p.excerpt.length}→${finalExcerpt.length}c${APPLY ? " · saved" : ""}`);
    } catch (err) {
      failed.push(`${p.slug}: ${(err as Error).message}`);
      console.log(`✗ ${p.slug} — ${(err as Error).message}`);
    }
  }
  console.log(`\n${ok}/${todo.length} ${APPLY ? "upgraded" : "passed checks"}${failed.length ? ` · ${failed.length} skipped` : ""} · previews in ${out}/`);
  process.exit(0);
}

void main();
