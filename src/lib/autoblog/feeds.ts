import "server-only";
import { fetchPublicRaw } from "@/lib/web-source";
import type { Feed } from "./config";

export type FeedItem = { id: string; source: string; title: string; url: string; date: string; summary: string };

/* Feeds come from third parties, so parsing is linear (indexOf-based) and bounded: lazy regexes like
   /<item[\s>][\s\S]*?<\/item>/ take minutes on a crafted 3 MB feed full of unclosed tags. */

/** A character reference → its character, or "" when it isn't a valid code point (never throws). */
const codePoint = (n: number) => (Number.isInteger(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "");

const decode = (s: string) =>
  s
    .split("<![CDATA[")
    .join("")
    .split("]]>")
    .join("")
    .replace(/<[^<>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d{1,7});/g, (_, n) => codePoint(Number(n)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => codePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const MAX_BLOCK = 65_536;
const nameEnds = (c: string | undefined) => c === ">" || c === "/" || c === " " || c === "\t" || c === "\n" || c === "\r";

/** The <item>…</item> (or <entry>) blocks of a feed, each capped at 64 KB. */
function feedBlocks(xml: string, name: string, max = 60): string[] {
  const lower = xml.toLowerCase();
  const close = `</${name}>`;
  const out: string[] = [];
  let i = 0;
  while (out.length < max) {
    const start = lower.indexOf(`<${name}`, i);
    if (start < 0) break;
    if (!nameEnds(lower[start + name.length + 1])) {
      i = start + name.length + 1; // e.g. <itemize> — not our tag
      continue;
    }
    const end = lower.indexOf(close, start);
    if (end < 0) break;
    out.push(xml.slice(start, Math.min(end + close.length, start + MAX_BLOCK)));
    i = end + close.length;
  }
  return out;
}

/** Text content of the first <name>…</name> in a block ("" if missing). Skips self-closing tags. */
function tag(block: string, name: string): string {
  const lower = block.toLowerCase();
  const n = name.toLowerCase();
  let i = 0;
  for (;;) {
    const s = lower.indexOf(`<${n}`, i);
    if (s < 0) return "";
    if (!nameEnds(lower[s + n.length + 1])) {
      i = s + 1;
      continue;
    }
    const gt = lower.indexOf(">", s);
    if (gt < 0) return "";
    if (lower[gt - 1] === "/") {
      i = gt + 1; // <link href="…"/>
      continue;
    }
    const end = lower.indexOf(`</${n}>`, gt);
    return end < 0 ? "" : block.slice(gt + 1, end);
  }
}

/** href of the first <link …> tag (preferring rel="alternate"), for Atom feeds. */
function linkHref(block: string): string {
  const lower = block.toLowerCase();
  let first = "";
  let i = 0;
  for (let n = 0; n < 20; n++) {
    const s = lower.indexOf("<link", i);
    if (s < 0) break;
    const gt = lower.indexOf(">", s);
    if (gt < 0 || gt - s > 2000) break;
    const attrs = block.slice(s, gt);
    const href = attrs.match(/\shref=["']([^"']{1,2000})["']/i)?.[1] ?? "";
    if (href && /\srel=["']alternate["']/i.test(attrs)) return href;
    if (href && !first && !/\srel=["'](?!alternate)/i.test(attrs)) first = href;
    i = gt + 1;
  }
  return first;
}

/**
 * A normalised https URL that's safe to put inside Markdown "(…)": parsed by the URL parser (spaces etc.
 * encoded), https only, no credentials, and parentheses percent-encoded. null if it isn't one.
 */
export function safeHttpsUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.href.length > 2000) return null;
    return u.href.replace(/\(/g, "%28").replace(/\)/g, "%29");
  } catch {
    return null;
  }
}

/** Parses RSS 2.0 and Atom without dependencies. */
export function parseFeed(xml: string, source: string): Omit<FeedItem, "id">[] {
  let blocks = feedBlocks(xml, "item");
  if (!blocks.length) blocks = feedBlocks(xml, "entry");
  return blocks.slice(0, 40).flatMap((b) => {
    const title = decode(tag(b, "title"));
    const link = decode(tag(b, "link")) || linkHref(b) || decode(tag(b, "guid"));
    // The ORIGINAL publish date — an "updated" stamp would make an old article look new.
    const rawDate = decode(tag(b, "pubDate") || tag(b, "published") || tag(b, "dc:date") || tag(b, "updated"));
    const time = Date.parse(rawDate);
    if (time > Date.now() + 3_600_000) return []; // dated in the future — not trustworthy
    const summary = decode(tag(b, "description") || tag(b, "summary") || tag(b, "content")).slice(0, 400);
    const url = safeHttpsUrl(link);
    if (!title || !url || Number.isNaN(time)) return [];
    return [{ source, title: title.slice(0, 200), url, date: new Date(time).toISOString(), summary }];
  });
}

export type RawItem = Omit<FeedItem, "id">;

/** Feeds read at the same time. DNS lookups share a small thread pool, so firing 100+ at once makes most time out. */
const CONCURRENCY = 12;
/** Hard limit per feed, including the DNS lookup. */
const FEED_TIMEOUT_MS = 6_000;

function withTimeout<T>(p: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("The site didn't respond in time.")), ms)))]).finally(() =>
    clearTimeout(timer),
  );
}

/** Reads feeds with a small worker pool; one slow or broken feed never blocks the rest. Newest 25 items per feed. */
export async function readFeeds(feeds: Feed[]): Promise<{ items: RawItem[]; errors: string[] }> {
  const errors: string[] = [];
  const items: RawItem[] = [];
  let next = 0;
  const worker = async () => {
    while (next < feeds.length) {
      const f = feeds[next++];
      try {
        const { text } = await withTimeout(
          fetchPublicRaw(f.url, { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml", timeoutMs: FEED_TIMEOUT_MS }),
          FEED_TIMEOUT_MS,
        );
        items.push(...parseFeed(text, f.label).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 25));
      } catch (err) {
        errors.push(`${f.label}: ${(err as Error).message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, feeds.length) }, worker));
  return { items, errors };
}

/** De-duplicates by URL, newest first, and gives each story a short id (s1, s2…) for Gemini to refer to. */
export function finalizeItems(raw: RawItem[]): FeedItem[] {
  const seen = new Set<string>();
  return raw
    .filter((i) => !seen.has(i.url) && seen.add(i.url))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((i, n) => ({ ...i, id: `s${n + 1}` }));
}

/** Reads every enabled feed in one go (used for small lists and tests; the pipeline reads in batches). */
export async function collectItems(feeds: Feed[]) {
  const { items, errors } = await readFeeds(feeds.filter((f) => f.enabled));
  return { items: finalizeItems(items), errors };
}

/* ───────── choosing what Gemini sees ───────── */

/** Topics the blog cares about — stories mentioning them rank higher. */
const BASE_TERMS = [
  "react", "next.js", "nextjs", "javascript", "typescript", "node.js", "nodejs", "css", "html", "browser", "chrome", "safari",
  "firefox", "webkit", "frontend", "front-end", "web", "vite", "npm", "performance", "accessibility", "a11y", "webassembly",
  "wasm", "ai", "llm", "copilot", "agent", "agents", "security", "vulnerability", "framework", "release", "tailwind", "svelte",
  "vue", "astro", "deno", "bun", "vercel", "cloudflare", "api", "developer", "developers",
  // backend, data and ops — the full stack, not only the frontend
  "express", "postgres", "postgresql", "database", "sql", "prisma", "drizzle", "redis", "docker", "kubernetes",
  "aws", "serverless", "stripe", "github", "devops",
  // AI for developers
  "openai", "anthropic", "claude", "gemini", "gpt",
];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Relevance of a story to the blog focus: title matches count double. */
export function relevance(item: Pick<FeedItem, "title" | "summary">, terms: RegExp[]) {
  let score = 0;
  for (const re of terms) {
    if (re.test(item.title)) score += 2;
    else if (re.test(item.summary)) score += 1;
  }
  return score;
}

/** Word-boundary matchers for the base topics plus the significant words of the admin "focus" text. */
export function focusTerms(focus: string) {
  const extra = (focus.toLowerCase().match(/[a-z][a-z0-9.+#-]{2,}/g) ?? []).filter((w) => !/^(and|the|for|with|that|news|issues|affect|apps|tools|features|developer|developers)$/.test(w));
  return [...new Set([...BASE_TERMS, ...extra])].map((t) => new RegExp(`(^|[^a-z0-9])${escapeRe(t)}($|[^a-z0-9])`, "i"));
}

/**
 * The shortlist Gemini picks from: most relevant first, newest breaking ties, and at most `perSource`
 * stories from any one source — so 100+ sources stay fair and one busy feed can't fill the list.
 */
export function pickPool<T extends FeedItem>(items: T[], focus: string, max = 120, perSource = 3): T[] {
  const terms = focusTerms(focus);
  const ranked = items.map((i) => ({ i, s: relevance(i, terms) })).sort((a, b) => b.s - a.s || b.i.date.localeCompare(a.i.date));
  const per = new Map<string, number>();
  const out: T[] = [];
  for (const { i } of ranked) {
    if (out.length >= max) break;
    const n = per.get(i.source) ?? 0;
    if (n >= perSource) continue;
    per.set(i.source, n + 1);
    out.push(i);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Quick check for the admin "Add source" form. */
export async function testFeed(url: string) {
  const { text } = await fetchPublicRaw(url, { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml", timeoutMs: 10_000 });
  const items = parseFeed(text, "test");
  return { count: items.length, latest: items.sort((a, b) => b.date.localeCompare(a.date))[0] ?? null };
}
