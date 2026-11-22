import "server-only";
import { getSetting } from "./settings";

/**
 * Bing Webmaster Tools — Submission API (the automated version of Bing's "Submit URLs" tool).
 *
 *  - submitUrlsToBing(): sends pages to Bing for crawling; used the moment a post is published or edited
 *    (alongside IndexNow and the Google sitemap resubmit).
 *  - bingDailyCatchUp(): once a day, asks Bing which sitemap pages it still hasn't crawled and resubmits
 *    those, within Bing's daily quota.
 *
 * Auth: an API key from Bing Webmaster Tools → Settings → API access, saved encrypted in
 * Admin → Settings → SEO → "Bing Webmaster API key". Without a key everything reports "not set up".
 * Bing's index also feeds DuckDuckGo, Yahoo, Ecosia, ChatGPT search and Microsoft Copilot.
 */
const API = "https://ssl.bing.com/webmaster/api.svc/json";

async function setup() {
  const key = await getSetting("seo.bingApiKey");
  const siteUrl = ((await getSetting("seo.siteUrl")) || "https://sakebul.com").replace(/\/+$/, "");
  const live = process.env.NODE_ENV === "production" && !/localhost|\.local$/.test(new URL(siteUrl).hostname);
  return { key, siteUrl, live };
}

async function call<T>(method: string, key: string, init?: { body: unknown }, query: Record<string, string> = {}): Promise<T> {
  const u = new URL(`${API}/${method}`);
  u.searchParams.set("apikey", key);
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  const res = await fetch(u, {
    method: init ? "POST" : "GET",
    headers: init ? { "Content-Type": "application/json; charset=utf-8" } : undefined,
    body: init ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 160);
    try {
      msg = (JSON.parse(text) as { Message?: string }).Message ?? msg;
    } catch {
      /* not JSON */
    }
    throw new Error(`Bing HTTP ${res.status}: ${msg}`);
  }
  return (JSON.parse(text || "{}") as { d: T }).d;
}

/** How many more URLs Bing accepts today. */
export async function bingQuota(): Promise<number | null> {
  const { key, siteUrl } = await setup();
  if (!key) return null;
  const q = await call<{ DailyQuota?: number }>("GetUrlSubmissionQuota", key, undefined, { siteUrl: `${siteUrl}/` });
  return q?.DailyQuota ?? null;
}

/** Submits these pages to Bing (only the site's own URLs, at most what today's quota allows). */
export async function submitUrlsToBing(urls: string[]): Promise<string> {
  const { key, siteUrl, live } = await setup();
  if (!key) return "bing api: not set up (no API key)";
  if (!live) return "bing api: skipped (not the live site)";
  const host = new URL(siteUrl).hostname;
  let list = [...new Set(urls)].filter((u) => {
    try {
      return new URL(u).hostname === host;
    } catch {
      return false;
    }
  });
  if (!list.length) return "bing api: nothing to send";
  const quota = await bingQuota().catch(() => null);
  if (quota !== null) {
    if (quota <= 0) return "bing api: today's quota is used up";
    list = list.slice(0, quota);
  }
  await call("SubmitUrlBatch", key, { body: { siteUrl: `${siteUrl}/`, urlList: list } });
  return `bing api: submitted ${list.length} URL(s)`;
}

type UrlInfo = { LastCrawledDate?: string; HttpStatus?: number };

/** "/Date(1795363200000)/" → ms (Bing uses year 1 / 0 for "never"). */
const bingDate = (s?: string) => Number(/\/Date\((-?\d+)/.exec(s ?? "")?.[1] ?? 0);

/**
 * Once a day: every page in the sitemap that Bing hasn't crawled yet (or couldn't fetch) is submitted again,
 * newest pages first, within the daily quota. Pages Bing has already crawled are left alone.
 */
export async function bingDailyCatchUp(): Promise<string> {
  const { key, siteUrl, live } = await setup();
  if (!key) return "bing catch-up: not set up (no API key)";
  if (!live) return "bing catch-up: skipped (not the live site)";
  const xml = await (await fetch(`${siteUrl}/sitemap.xml`, { cache: "no-store", signal: AbortSignal.timeout(15_000) })).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => u.startsWith(siteUrl));
  const pending: string[] = [];
  // Checked 6 at a time, so the whole sitemap fits in one short background run.
  for (let i = 0; i < urls.length; i += 6) {
    const results = await Promise.all(
      urls.slice(i, i + 6).map(async (url) => {
        try {
          const info = await call<UrlInfo>("GetUrlInfo", key, undefined, { siteUrl: `${siteUrl}/`, url });
          return bingDate(info?.LastCrawledDate) > Date.UTC(2000, 0, 1) && (info?.HttpStatus ?? 200) < 400 ? null : url;
        } catch {
          return url; // Bing doesn't know it yet
        }
      }),
    );
    pending.push(...(results.filter(Boolean) as string[]));
  }
  if (!pending.length) return `bing catch-up: all ${urls.length} pages already crawled`;
  return `bing catch-up: ${pending.length} of ${urls.length} not crawled yet → ${await submitUrlsToBing(pending)}`;
}
