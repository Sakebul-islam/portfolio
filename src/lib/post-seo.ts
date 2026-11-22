/**
 * Reads SEO/GEO facts out of a post's Markdown, for structured data (schema.org):
 *  - the FAQ section ("## FAQ" / "## Frequently asked questions" with "### Question?" items) → FAQPage
 *  - the links under "## Sources" → `citation` on the BlogPosting
 *  - the "## Key takeaways" bullets → a short summary AI assistants and voice search can quote
 * Pure functions: no network, safe to run anywhere.
 */

/** Markdown → plain text (for JSON-LD values; never rendered as HTML). */
export function plainText(md: string) {
  // Inline code is kept as written (e.g. `<Activity>`), so set it aside before HTML tags are stripped.
  const code: string[] = [];
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, (_, c: string) => `\u0000${code.push(c) - 1}\u0000`)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|\*|_|~~)(.+?)\1/g, "$2")
    .replace(/^\s{0,3}(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => code[Number(i)])
    .replace(/\s+/g, " ")
    .trim();
}

/** The body of the first `## <heading>` section matching `re` (up to the next `## `), or "". */
function section(md: string, re: RegExp) {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+/.test(l) && re.test(l.replace(/^##\s+/, "").trim()));
  if (start < 0) return "";
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^##\s+/.test(l)) break;
    out.push(l);
  }
  return out.join("\n");
}

export type Faq = { question: string; answer: string };

/** "### Question?" + answer paragraphs inside the FAQ section (max 10, sensible lengths only). */
export function extractFaq(md: string): Faq[] {
  const body = section(md, /^(faq|faqs|frequently asked questions)\b/i);
  if (!body) return [];
  const faqs: Faq[] = [];
  const parts = body.split(/^###\s+/m).slice(1);
  for (const part of parts) {
    const [first, ...rest] = part.split(/\r?\n/);
    const question = plainText(first).replace(/^Q[:.]\s*/i, "");
    const answer = plainText(rest.join("\n")).replace(/^A[:.]\s*/i, "");
    if (question.length >= 8 && question.length <= 200 && answer.length >= 20 && answer.length <= 1200) faqs.push({ question, answer });
    if (faqs.length === 10) break;
  }
  return faqs;
}

export type Citation = { name: string; url: string };

/**
 * The first link of each list item under "## Sources" (https only). Only list items count, so the italic
 * photo-credit note the auto-blog adds below the list (“*Cover photo: … · CC0*”) isn't mistaken for a source.
 */
export function extractSources(md: string): Citation[] {
  const body = section(md, /^sources?\b|^references?\b/i);
  const out: Citation[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (!/^\s{0,3}(?:[-*+]|\d+[.)])\s+/.test(line)) continue;
    const m = /\[([^\]]{1,300})\]\((https:\/\/[^)\s]{1,2000})\)/.exec(line);
    if (m && !out.some((c) => c.url === m[2])) out.push({ name: plainText(m[1]), url: m[2] });
  }
  return out.slice(0, 10);
}

/** Bullets of the "## Key takeaways" / "## TL;DR" section, as plain sentences. */
export function extractTakeaways(md: string): string[] {
  const body = section(md, /^(key takeaways|takeaways|tl;?dr|summary|in short)\b/i);
  return body
    .split(/\r?\n/)
    .filter((l) => /^\s{0,3}(?:[-*+]|\d+[.)])\s+/.test(l))
    .map((l) => plainText(l))
    .filter((t) => t.length >= 10)
    .slice(0, 8);
}
