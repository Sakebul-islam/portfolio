import "server-only";
import { fetchPublicRaw } from "@/lib/web-source";
import type { Feed } from "./config";

export type FeedItem = { id: string; source: string; title: string; url: string; date: string; summary: string };

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const tag = (block: string, name: string) => block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? "";

/** Parses RSS 2.0 and Atom without dependencies. */
export function parseFeed(xml: string, source: string): Omit<FeedItem, "id">[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  return blocks.slice(0, 40).flatMap((b) => {
    const title = decode(tag(b, "title"));
    const link =
      decode(tag(b, "link")) ||
      b.match(/<link[^>]+rel=["']alternate["'][^>]*href=["']([^"']+)["']/i)?.[1] ||
      b.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] ||
      decode(tag(b, "guid"));
    const rawDate = decode(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"));
    const time = Date.parse(rawDate);
    const summary = decode(tag(b, "description") || tag(b, "summary") || tag(b, "content")).slice(0, 400);
    if (!title || !/^https:\/\//.test(link) || Number.isNaN(time)) return [];
    return [{ source, title: title.slice(0, 200), url: link.trim(), date: new Date(time).toISOString(), summary }];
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
