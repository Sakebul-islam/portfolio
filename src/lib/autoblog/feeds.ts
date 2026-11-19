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

/** Reads every enabled feed in parallel; one slow or broken feed never blocks the rest. */
export async function collectItems(feeds: Feed[]) {
  const errors: string[] = [];
  const results = await Promise.all(
    feeds
      .filter((f) => f.enabled)
      .map(async (f) => {
        try {
          const { text } = await fetchPublicRaw(f.url, { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml", timeoutMs: 8_000 });
          return parseFeed(text, f.label);
        } catch (err) {
          errors.push(`${f.label}: ${(err as Error).message}`);
          return [];
        }
      }),
  );
  const seen = new Set<string>();
  const items = results
    .flat()
    .filter((i) => !seen.has(i.url) && seen.add(i.url))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((i, n) => ({ ...i, id: `s${n + 1}` }));
  return { items, errors };
}

/** Quick check for the admin "Add source" form. */
export async function testFeed(url: string) {
  const { text } = await fetchPublicRaw(url, { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml", timeoutMs: 10_000 });
  const items = parseFeed(text, "test");
  return { count: items.length, latest: items.sort((a, b) => b.date.localeCompare(a.date))[0] ?? null };
}
