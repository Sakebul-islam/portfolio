/**
 * Brings existing blog posts up to the SEO/GEO structure new auto-blog posts get:
 *   - "## Key takeaways" (3–5 factual bullets) after the opening paragraph
 *   - "## FAQ" (3–4 "### Question?" + short answers) before "## Bottom line"
 *   - up to 2 links to related posts on the blog
 *   - a meta description (excerpt) of 140–160 characters — only if the current one isn't already that length
 * Nothing else changes: title, slug, every original paragraph, heading, link, image, code block, the
 * Sources section and photo credits are kept exactly. Every result is checked for that.
 *
 *   npm run geo:posts                  # dry run — writes proposals to backups/geo-preview/<slug>.md
 *   npm run geo:posts -- --slug a-b    # dry run for one post
 *   npm run geo:posts -- --apply       # saves the proposals that passed the checks (exactly what the
 *                                      # preview files show — Gemini isn't asked again). A post edited
 *                                      # since its preview was made is skipped.
 *
 * Uses DATABASE_URL and SETTINGS_ENCRYPTION_KEY (for the Gemini key in Settings → AI) from .env.local.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const APPLY = process.argv.includes("--apply");
const ONLY = process.argv.includes("--slug") ? process.argv[process.argv.indexOf("--slug") + 1] : "";
const SKIP = new Set(["hello-world"]); // the hand-written intro post
const OUT = "backups/geo-preview";

type Row = { id: string; slug: string; title: string; excerpt: string; content: string; tags: string[] };
type Preview = { hash: string; excerpt: string; content: string };

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const norm = (s: string) => s.replace(/\r\n?/g, "\n"); // some posts were saved with Windows line breaks

/** Body (what Gemini may extend) and tail (Sources + credits, kept byte-for-byte). */
function split(md: string) {
  const i = md.search(/^##\s+Sources?\b/im);
  return i < 0 ? { body: md.trim(), tail: "" } : { body: md.slice(0, i).trim(), tail: md.slice(i).trim() };
}

/** Preview file: a JSON header line (original hash, excerpt, status), then the proposed Markdown. */
const writePreview = (slug: string, meta: { hash: string; excerpt: string; problems: string[] }, content: string) =>
  writeFileSync(`${OUT}/${slug}.md`, `<!-- ${JSON.stringify(meta)} -->\n\n${content}\n`);
function readPreview(slug: string): (Preview & { problems: string[] }) | null {
  if (!existsSync(`${OUT}/${slug}.md`)) return null;
  const raw = readFileSync(`${OUT}/${slug}.md`, "utf8");
  const m = /^<!-- (\{.*\}) -->\n\n/.exec(raw);
  if (!m) return null;
  const meta = JSON.parse(m[1]) as { hash: string; excerpt: string; problems: string[] };
  return { ...meta, content: raw.slice(m[0].length).trim() };
}

const SYSTEM = `You improve an EXISTING, already-published blog post by Sakebul Islam for SEO and GEO (so search engines and AI assistants like ChatGPT, Perplexity, Gemini and Google AI Overviews can understand, quote and cite it).

You may ONLY make these changes:
1. Insert "## Key takeaways" right after the opening paragraph(s), before the first existing ## heading: 3–5 bullets, each one complete, self-contained sentence with a concrete fact taken from the post.
2. Insert "## FAQ" right before "## Bottom line" (or before the last section, e.g. "Final Thoughts", if there is no Bottom line): 3–4 questions developers actually search for, each as "### <question>?" followed by a 2–3 sentence answer that stands alone. Answers use ONLY facts already in the post.
3. Add links to 1–2 RELATED POSTS where genuinely relevant, by adding ONE new short sentence as its own paragraph at the end of a relevant section (never edit an existing sentence). Use the exact URL.
4. Write a new excerpt: 140–160 characters, one plain sentence answering "what is this and why should I care", including the post's main topic keyword.

Everything else must stay EXACTLY as written, character for character: every existing heading, paragraph, sentence, list, link, image, italic credit line, code block and their order. Do not fix, reword, shorten, merge, split or "improve" existing text, and never rename or remove a heading. Do not add facts, numbers, dates, versions, opinions or links that are not already in the post (except the related-post links). No title heading, no Sources section.

Reply in exactly this format (no JSON, no code fence around the whole reply):
EXCERPT: <the excerpt>
=====BODY=====
<the full Markdown body with your insertions>`;

async function main() {
  const { db, schema } = await import("../src/db");
  const { and, eq, lte } = await import("drizzle-orm");
  const { getSetting } = await import("../src/lib/settings");
  const { generateGemini } = await import("../src/lib/gemini");
  const { extractFaq, extractTakeaways, plainText } = await import("../src/lib/post-seo");
  if (!db) throw new Error("No DATABASE_URL");
  const siteUrl = ((await getSetting("seo.siteUrl")) || "https://sakebul.com").replace(/\/+$/, "");

  const all = (await db
    .select({ id: schema.posts.id, slug: schema.posts.slug, title: schema.posts.title, excerpt: schema.posts.excerpt, content: schema.posts.content, tags: schema.posts.tags })
    .from(schema.posts)
    .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))) as Row[];
  const todo = all.filter(
    (p) => !SKIP.has(p.slug) && (!ONLY || p.slug === ONLY) && !(/^##\s+key takeaways/im.test(p.content) && /^##\s+(faq|frequently)/im.test(p.content)),
  );
  console.log(`${APPLY ? "APPLY" : "DRY RUN"} · ${todo.length} of ${all.length} published posts to upgrade`);
  mkdirSync(OUT, { recursive: true });

  /* ───────── apply: save the reviewed previews ───────── */
  if (APPLY) {
    let saved = 0;
    for (const p of todo) {
      const pv = readPreview(p.slug);
      if (!pv) console.log(`– ${p.slug}: no preview — run the dry run first`);
      else if (pv.problems.length) console.log(`– ${p.slug}: preview didn't pass the checks — skipped`);
      else if (pv.hash !== hash(p.content)) console.log(`– ${p.slug}: post was edited after its preview — run the dry run again`);
      else {
        await db.update(schema.posts).set({ content: pv.content, excerpt: pv.excerpt, updatedAt: new Date() }).where(eq(schema.posts.id, p.id));
        saved++;
        console.log(`✓ ${p.slug} · saved`);
      }
    }
    console.log(`\n${saved}/${todo.length} upgraded`);
    process.exit(0);
  }

  /* ───────── dry run: ask Gemini, check, write previews ───────── */
  const apiKey = await getSetting("ai.geminiKey");
  if (!apiKey) throw new Error("No Gemini key in Settings → AI");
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
  const FENCE = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm;

  let ok = 0;
  const failed: string[] = [];
  for (const p of todo) {
    const { body, tail } = split(norm(p.content));
    const rel = related(p);
    const relUrls = new Set(rel.map((r) => r.url));
    try {
      // Gemini is sometimes busy (503) or replies in the wrong shape — try up to 3 times.
      let reply: { excerpt: string; content: string } | null = null;
      for (let attempt = 1; !reply; attempt++) {
        try {
          const { text } = await generateGemini({
            apiKey,
            contents: `TITLE: ${p.title}\nCURRENT EXCERPT: ${p.excerpt}\n\nRELATED POSTS (link 1–2 only where genuinely relevant, exact URL, descriptive anchor text):\n${
              rel.map((r) => `- ${r.title} — ${r.url}`).join("\n") || "(none)"
            }\n\n===== POST BODY (Markdown) =====\n\n${body}`,
            config: { temperature: 0.2, maxOutputTokens: 8192, systemInstruction: SYSTEM },
            firstTokenMs: 15_000,
            totalMs: 120_000,
          });
          const m = /^\s*EXCERPT:\s*(.+?)\s*\n=+BODY=+\s*\n([\s\S]+)$/.exec(norm(text));
          if (!m) throw new Error("reply wasn't in the expected format");
          reply = { excerpt: m[1].replace(/\s+/g, " ").trim(), content: m[2].trim() };
        } catch (err) {
          if (attempt >= 3) throw err;
          console.log(`  … ${p.slug}: ${(err as Error).message.slice(0, 80)} — retrying`);
          await new Promise((r) => setTimeout(r, 8000 * attempt));
        }
      }
      const { content } = reply;

      // ── checks: nothing original lost or changed ──
      const problems: string[] = [];
      for (const m of body.matchAll(FENCE)) if (!content.includes(m[0].trim())) problems.push(`code block changed: ${m[0].slice(0, 50)}`);
      const newPlain = plainText(content);
      for (const b of body.replace(FENCE, "\n\n").split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)) {
        const t = plainText(b);
        if (t && !newPlain.includes(t)) problems.push(`text changed/missing: “${t.slice(0, 70)}…”`);
      }
      for (const h of body.match(/^#{2,6} .+$/gm) ?? []) if (!content.includes(h)) problems.push(`heading changed: ${h}`);
      for (const m of body.matchAll(/!\[[^\]]*\]\([^)]+\)/g)) if (!content.includes(m[0])) problems.push("image missing");
      const oldUrls = new Set([...body.matchAll(/\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1]));
      for (const u of oldUrls) if (!content.includes(u)) problems.push(`link missing: ${u}`);
      const newUrls = [...content.matchAll(/\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1]).filter((u) => !oldUrls.has(u));
      for (const u of newUrls) if (!relUrls.has(u)) problems.push(`unexpected new link: ${u}`);
      const takeaways = extractTakeaways(content);
      const faq = extractFaq(content);
      if (takeaways.length < 3) problems.push(`only ${takeaways.length} takeaways`);
      if (faq.length < 3) problems.push(`only ${faq.length} FAQ questions`);

      // Keep a good existing description; use the new one only if it's the right length.
      const oldOk = p.excerpt.length >= 140 && p.excerpt.length <= 160;
      const newOk = reply.excerpt.length >= 135 && reply.excerpt.length <= 165;
      const excerpt = oldOk || !newOk ? p.excerpt : reply.excerpt;
      const finalContent = tail ? `${content}\n\n${tail}` : content;
      writePreview(p.slug, { hash: hash(p.content), excerpt, problems }, finalContent);

      if (problems.length) {
        failed.push(p.slug);
        console.log(`✗ ${p.slug} — ${problems.length} problem(s): ${problems.slice(0, 2).join(" | ")}`);
        continue;
      }
      ok++;
      console.log(`✓ ${p.slug} — ${takeaways.length} takeaways, ${faq.length} FAQ, ${newUrls.length} internal link(s), excerpt ${p.excerpt.length}→${excerpt.length}c`);
    } catch (err) {
      failed.push(p.slug);
      console.log(`✗ ${p.slug} — ${(err as Error).message.slice(0, 160)}`);
    }
  }
  console.log(`\n${ok}/${todo.length} passed checks${failed.length ? ` · ${failed.length} failed: ${failed.join(", ")}` : ""} · previews in ${OUT}/`);
  process.exit(0);
}

void main();
