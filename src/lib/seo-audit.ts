/**
 * SEO Doctor — pure audit logic (no I/O, no imports), shared by the admin page and its actions.
 *
 * Every check returns an issue with a severity and a concrete fix; the score starts at 100 and
 * loses points per issue (errors cost the most), clamped to 0–100.
 */

export type Severity = "error" | "warn" | "info";

/** Which one-click action (if any) fixes an issue. */
export type FixAction = "ai-meta" | "related" | "edit";

export type IssueId =
  | "title-missing"
  | "title-short"
  | "title-long"
  | "excerpt-missing"
  | "excerpt-short"
  | "excerpt-long"
  | "slug-long"
  | "slug-format"
  | "cover-missing"
  | "thin-content"
  | "few-headings"
  | "image-alt"
  | "no-internal-link"
  | "tags-few"
  | "tags-many"
  | "dup-title"
  | "dup-excerpt"
  | "keyword-intro";

export type Issue = { id: IssueId; severity: Severity; label: string; detail: string; fix: string; action: FixAction };

export type AuditInput = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverUrl: string | null;
  tags: string[];
  published: boolean;
  publishedAt: Date | string | null;
};

export type AuditStats = {
  words: number;
  headings: number;
  internalLinks: number;
  externalLinks: number;
  images: number;
  imagesMissingAlt: number;
  titleLen: number;
  excerptLen: number;
  keyword: string;
};

export type PostAudit = {
  id: string;
  slug: string;
  title: string;
  status: "published" | "scheduled" | "draft";
  score: number;
  issues: Issue[];
  stats: AuditStats;
};

export const LIMITS = {
  title: [30, 65],
  excerpt: [120, 160],
  slugMax: 60,
  minWords: 300,
  minHeadings: 2,
  tags: [2, 5],
} as const;

const PENALTY: Record<Severity, number> = { error: 20, warn: 8, info: 3 };
const SEVERITY_RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

/** "Good" = no errors and a score of at least this. */
export const GOOD_SCORE = 80;

/* ───────── markdown helpers ───────── */

/** Removes fenced code blocks (``` or ~~~) so their contents aren't mistaken for headings/links. */
export function stripCode(md: string) {
  return md.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, "").replace(/`[^`\n]*`/g, "");
}

const IMAGE_RE = /!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const LINK_RE = /(?<!!)\[([^\]]*)\]\(\s*<?([^\s()>]+(?:\([^\s()]*\)[^\s()>]*)*)>?(?:\s+"[^"]*")?\s*\)/g;

/** All link targets in markdown links, autolinks and bare URLs (images excluded). */
export function linkTargets(md: string): string[] {
  const text = stripCode(md).replace(IMAGE_RE, " ");
  const out: string[] = [];
  for (const m of text.matchAll(LINK_RE)) out.push(m[2]);
  const rest = text.replace(LINK_RE, " ");
  for (const m of rest.matchAll(/<(https?:\/\/[^>\s]+)>|(?<![("'=])\bhttps?:\/\/[^\s<>()"'\]]+/g)) {
    out.push((m[1] ?? m[0]).replace(/[.,;:!?]+$/, ""));
  }
  return out;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isInternal(href: string, siteHost: string) {
  if (href.startsWith("/") && !href.startsWith("//")) return true;
  if (href.startsWith("#")) return false;
  return Boolean(siteHost) && hostOf(href) === siteHost;
}

/** Unique external https:// links (not the site itself), in order of appearance. */
export function externalLinks(md: string, siteUrl = "", max = Infinity): string[] {
  const siteHost = hostOf(siteUrl);
  const seen = new Set<string>();
  for (const href of linkTargets(md)) {
    if (!/^https:\/\//i.test(href) || isInternal(href, siteHost)) continue;
    seen.add(href);
    if (seen.size >= max) break;
  }
  return [...seen];
}

/** Readable word count: markdown syntax and URLs don't count as words. */
export function wordCount(md: string) {
  const text = md
    .replace(/^(```|~~~)[^\n]*$/gm, " ")
    .replace(IMAGE_RE, " ")
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#>*_~`|[\]]+/g, " ");
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** "## " headings, ignoring the boilerplate sections (Sources, Related reading). */
export function h2Headings(md: string) {
  return [...stripCode(md).matchAll(/^##[ \t]+(.+?)[ \t#]*$/gm)].map((m) => m[1].trim()).filter((h) => !/^(sources|references|related reading)$/i.test(h));
}

/** First real paragraph (not a heading, image, list, quote, rule or code). */
export function firstParagraph(md: string) {
  const blocks = stripCode(md).split(/\n\s*\n/);
  for (const raw of blocks) {
    const b = raw.trim();
    if (!b || /^(#{1,6}\s|!\[|[-*+]\s|\d+\.\s|>|---|\*\*\*|<!--|<[a-z]|\|)/i.test(b)) continue;
    return b;
  }
  return "";
}

const STOP = new Set(
  (
    "a an the and or but if of in on at to for from by with into onto over under about as is are was were be been being it its this that these those " +
    "how why what when where who which whose your you yours my mine our we us i me he she they them their his her here there now new just " +
    "can could should would will shall may might must do does did done get gets got has have had not no yes all any some more most less very " +
    "than then so too also only even still vs via per out up down off one two three first last next every each"
  ).split(" "),
);

/** The title's first significant word (lowercased), e.g. "How Next.js 16 caches pages" → "next.js". */
export function mainKeyword(title: string) {
  for (const raw of title.split(/\s+/)) {
    const w = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/['’]s$/i, "").toLowerCase();
    if (w.length >= 3 && !STOP.has(w)) return w;
  }
  return "";
}

/** Loose match: exact, or the same stem ("exploring" ≈ "explore", "models" ≈ "model"). */
export function mentions(text: string, keyword: string) {
  if (!keyword) return true;
  const t = text.toLowerCase();
  if (t.includes(keyword)) return true;
  const stem = keyword.replace(/(ing|ed|es|s)$/, "");
  return stem.length >= 4 && stem !== keyword && t.includes(stem);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/* ───────── the audit ───────── */

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function auditPost(p: AuditInput, ctx: { siteUrl?: string; titleCounts?: Map<string, number>; excerptCounts?: Map<string, number>; now?: Date } = {}): PostAudit {
  const siteHost = hostOf(ctx.siteUrl ?? "");
  const issues: Issue[] = [];
  const add = (id: IssueId, severity: Severity, label: string, detail: string, fix: string, action: FixAction = "edit") =>
    issues.push({ id, severity, label, detail, fix, action });

  const title = p.title.trim();
  const excerpt = p.excerpt.trim();
  const content = p.content ?? "";
  const [tMin, tMax] = LIMITS.title;
  const [eMin, eMax] = LIMITS.excerpt;

  // Title
  if (!title) add("title-missing", "error", "No title", "The post has no title.", "Add a clear, specific title (30–65 characters).", "ai-meta");
  else if (title.length < tMin)
    add("title-short", "warn", "Title too short", `${title.length} characters — aim for ${tMin}–${tMax}.`, "Add the main topic and a specific detail so it stands out in search results.", "ai-meta");
  else if (title.length > tMax)
    add("title-long", "warn", "Title too long", `${title.length} characters — Google cuts titles off after about ${tMax}.`, "Shorten it to the essential words; put the main keyword first.", "ai-meta");

  // Meta description (excerpt)
  if (!excerpt)
    add("excerpt-missing", "error", "No meta description", "The excerpt is empty, so search engines will pick random text.", `Write a ${eMin}–${eMax} character summary that makes people want to click.`, "ai-meta");
  else if (excerpt.length < eMin)
    add("excerpt-short", "warn", "Meta description too short", `${excerpt.length} characters — aim for ${eMin}–${eMax}.`, "Add what the reader will learn and why it matters.", "ai-meta");
  else if (excerpt.length > eMax)
    add("excerpt-long", "warn", "Meta description too long", `${excerpt.length} characters — it gets cut off after about ${eMax}.`, "Trim it to one or two tight sentences.", "ai-meta");

  // Slug
  if (p.slug.length > LIMITS.slugMax)
    add("slug-long", "info", "Long URL slug", `${p.slug.length} characters — short slugs (≤ ${LIMITS.slugMax}) are easier to share.`, "Shorten the slug in the editor (old links will stop working, so do it before sharing).");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug)) {
    const unicodeOk = /^[\p{Ll}\p{Lo}\p{M}\p{N}]+(?:-[\p{Ll}\p{Lo}\p{M}\p{N}]+)*$/u.test(p.slug);
    add(
      "slug-format",
      unicodeOk ? "info" : "warn",
      unicodeOk ? "Non-English URL slug" : "Messy URL slug",
      unicodeOk ? "Fine for Google, but ASCII slugs are easier to type and share." : "Use only lowercase letters, numbers and single hyphens.",
      "Edit the slug in the post editor (before you share the link).",
    );
  }

  // Cover image
  if (!p.coverUrl) add("cover-missing", "warn", "No cover image", "Posts without a cover look plain when shared on social media.", "Add a cover image in the post editor.");

  // Length & structure
  const words = wordCount(content);
  if (words < LIMITS.minWords)
    add(
      "thin-content",
      words < 150 ? "error" : "warn",
      "Thin content",
      `${plural(words, "word")} — posts under ${LIMITS.minWords} words rarely rank.`,
      "Expand it with examples, steps or your own take on the topic.",
    );
  const headings = h2Headings(content).length;
  if (headings < LIMITS.minHeadings)
    add("few-headings", "warn", "Few section headings", `${plural(headings, "“## ” heading")} — aim for at least ${LIMITS.minHeadings}.`, "Break the post into sections with ## headings that describe each part.");

  // Images
  const imgs = [...stripCode(content).matchAll(IMAGE_RE)];
  const htmlImgs = [...stripCode(content).matchAll(/<img\b[^>]*>/gi)];
  const missingAlt = imgs.filter((m) => !m[1].trim()).length + htmlImgs.filter((m) => !/\balt\s*=\s*["'][^"']+["']/i.test(m[0])).length;
  if (missingAlt)
    add("image-alt", "warn", "Images without alt text", `${plural(missingAlt, "image")} with no description (![](…)).`, "Describe each image inside the brackets: ![What the image shows](…).");

  // Links
  const targets = linkTargets(content);
  const internal = targets.filter((h) => isInternal(h, siteHost)).length;
  const external = targets.filter((h) => /^https?:\/\//i.test(h) && !isInternal(h, siteHost)).length;
  if (!internal)
    add("no-internal-link", "warn", "No internal links", "Nothing links to your other posts or pages.", "Link to at least one related post — use “Add related links”.", "related");

  // Tags
  const [tagMin, tagMax] = LIMITS.tags;
  if (p.tags.length < tagMin)
    add("tags-few", p.tags.length ? "info" : "warn", p.tags.length ? "Only one tag" : "No tags", `Use ${tagMin}–${tagMax} tags.`, "Add tags for the main topics — they power related posts.");
  else if (p.tags.length > tagMax)
    add("tags-many", "info", "Too many tags", `${p.tags.length} tags — ${tagMin}–${tagMax} focused tags work better.`, "Keep only the tags that describe the main topics.");

  // Duplicates across posts
  if (title && (ctx.titleCounts?.get(norm(title)) ?? 0) > 1)
    add("dup-title", "error", "Duplicate title", "Another post has the same title — search engines can't tell them apart.", "Make the title unique.", "ai-meta");
  if (excerpt && (ctx.excerptCounts?.get(norm(excerpt)) ?? 0) > 1)
    add("dup-excerpt", "warn", "Duplicate meta description", "Another post uses the same excerpt.", "Write a unique summary for this post.", "ai-meta");

  // Main keyword in the intro
  const keyword = mainKeyword(title);
  const intro = firstParagraph(content);
  if (keyword && intro && !mentions(intro, keyword))
    add("keyword-intro", "info", "Main keyword missing from intro", `“${keyword}” (from the title) isn't in the first paragraph.`, "Mention the main topic early — it helps readers and search engines.");

  issues.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  const score = Math.max(0, Math.min(100, 100 - issues.reduce((s, i) => s + PENALTY[i.severity], 0)));
  const now = ctx.now ?? new Date();
  const at = p.publishedAt ? new Date(p.publishedAt) : null;
  const status = !p.published ? "draft" : at && at > now ? "scheduled" : "published";

  return {
    id: p.id,
    slug: p.slug,
    title: title || "(untitled)",
    status,
    score,
    issues,
    stats: { words, headings, internalLinks: internal, externalLinks: external, images: imgs.length + htmlImgs.length, imagesMissingAlt: missingAlt, titleLen: title.length, excerptLen: excerpt.length, keyword },
  };
}

/** Audits every post (duplicates are detected across the whole set), worst score first. */
export function auditPosts(posts: AuditInput[], opts: { siteUrl?: string; now?: Date } = {}): PostAudit[] {
  const count = (vals: string[]) => {
    const m = new Map<string, number>();
    for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  };
  const titleCounts = count(posts.map((p) => norm(p.title)));
  const excerptCounts = count(posts.map((p) => norm(p.excerpt)));
  return posts
    .map((p) => auditPost(p, { ...opts, titleCounts, excerptCounts }))
    .sort((a, b) => a.score - b.score || b.issues.length - a.issues.length || a.title.localeCompare(b.title));
}

export const needsWork = (a: PostAudit) => a.score < GOOD_SCORE || a.issues.some((i) => i.severity === "error");

export type AuditSummary = {
  total: number;
  average: number;
  needsWork: number;
  good: number;
  common: { id: IssueId; label: string; severity: Severity; count: number }[];
};

export function summarize(audits: PostAudit[]): AuditSummary {
  const byId = new Map<IssueId, { id: IssueId; label: string; severity: Severity; count: number }>();
  for (const a of audits)
    for (const i of a.issues) {
      const e = byId.get(i.id) ?? { id: i.id, label: i.label, severity: i.severity, count: 0 };
      e.count++;
      // Keep the worst severity seen for this check.
      if (SEVERITY_RANK[i.severity] < SEVERITY_RANK[e.severity]) e.severity = i.severity;
      byId.set(i.id, e);
    }
  const bad = audits.filter(needsWork).length;
  return {
    total: audits.length,
    average: audits.length ? Math.round(audits.reduce((s, a) => s + a.score, 0) / audits.length) : 0,
    needsWork: bad,
    good: audits.length - bad,
    common: [...byId.values()].sort((a, b) => b.count - a.count || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]).slice(0, 6),
  };
}

/* ───────── "Add related links" (deterministic) ───────── */

export type RelatedCandidate = { id: string; slug: string; title: string; tags: string[]; publishedAt: Date | string | null };

export const RELATED_HEADING_RE = /^##[ \t]+Related reading[ \t#]*$/im;

/**
 * Up to `max` other posts: most shared tags first (newest breaks ties), topped up with the newest posts.
 * Posts the content already links to are skipped when possible.
 */
export function pickRelated(post: { id: string; tags: string[]; content: string }, candidates: RelatedCandidate[], max = 3): RelatedCandidate[] {
  const mine = new Set(post.tags.map((t) => t.toLowerCase()));
  const time = (c: RelatedCandidate) => (c.publishedAt ? new Date(c.publishedAt).getTime() : 0);
  const others = candidates.filter((c) => c.id !== post.id);
  const linked = (c: RelatedCandidate) => post.content.includes(`/blog/${c.slug})`) || post.content.includes(`/blog/${c.slug}#`);
  const pool = others.filter((c) => !linked(c)).length >= 2 ? others.filter((c) => !linked(c)) : others;
  const scored = pool
    .map((c) => ({ c, shared: c.tags.filter((t) => mine.has(t.toLowerCase())).length }))
    .sort((a, b) => b.shared - a.shared || time(b.c) - time(a.c));
  const picked = scored.filter((s) => s.shared > 0).slice(0, max).map((s) => s.c);
  for (const s of scored) {
    if (picked.length >= max) break;
    if (!picked.includes(s.c)) picked.push(s.c);
  }
  return picked;
}

const escTitle = (t: string) => t.replace(/([[\]\\])/g, "\\$1");

export function relatedSection(posts: { title: string; slug: string }[]) {
  return `## Related reading\n\n${posts.map((p) => `- [${escTitle(p.title.trim())}](/blog/${p.slug})`).join("\n")}\n`;
}

/**
 * Inserts the section before a trailing "## Sources" section, else before a final
 * "---\n\n*Cover photo by …*" credit, else at the end. Returns null if a "## Related reading" heading already exists.
 */
export function insertRelated(content: string, section: string): string | null {
  if (RELATED_HEADING_RE.test(content)) return null;
  const nl = content.includes("\r\n") ? "\r\n" : "\n";
  const md = content.replace(/\r\n/g, "\n");
  const block = section.trim();
  if (!md.trim()) return `${block}\n`.replace(/\n/g, nl);

  const sources = [...md.matchAll(/^##[ \t]+Sources[ \t#]*$/gim)].pop();
  let idx = sources?.index ?? -1;
  if (idx < 0) {
    const credit = md.match(/(?:^|\n)[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*\n+[ \t]*\*?_?(?:Cover|Cover photo|Photo|Image)\b[^\n]*\s*$/i);
    if (credit?.index !== undefined) idx = credit.index + (credit[0].startsWith("\n") ? 1 : 0);
  }
  const out = idx >= 0 ? `${md.slice(0, idx).replace(/\s+$/, "")}\n\n${block}\n\n${md.slice(idx)}` : `${md.replace(/\s+$/, "")}\n\n${block}\n`;
  return nl === "\n" ? out : out.replace(/\n/g, nl);
}
