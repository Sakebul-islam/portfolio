import "server-only";
import { createHmac } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSeo } from "./seo";
import { submitSitemapToGoogle } from "./google-search-console";
import { bingDailyCatchUp, submitUrlsToBing } from "./bing-webmaster";
import { getSiteUpdatedAt } from "./content";

/**
 * IndexNow (https://www.indexnow.org): tells Bing, Yandex, Naver, Seznam … about a new page the moment it
 * goes live, instead of waiting days for a crawl. Bing's index also feeds ChatGPT search and Microsoft
 * Copilot, so this gets new posts into AI answers sooner. (Google doesn't use IndexNow — it reads the sitemap.)
 *
 * The key is derived from ADMIN_SECRET (no extra setting) and published at /indexnow.txt, which proves to
 * the search engines that the pings really come from this site. It reveals nothing about the secret.
 */
export function indexNowKey() {
  const secret = process.env.ADMIN_SECRET ?? "";
  return secret.length >= 32 ? createHmac("sha256", secret).update("indexnow").digest("hex").slice(0, 32) : "";
}

/** Pings IndexNow with these URLs (all on the site's own host). Returns a short report. */
export async function pingIndexNow(urls: string[]): Promise<string> {
  const key = indexNowKey();
  const { siteUrl } = await getSeo();
  const host = new URL(siteUrl).hostname;
  if (!key) return "indexnow: no key (ADMIN_SECRET not set)";
  if (process.env.NODE_ENV !== "production" || host === "localhost" || host.endsWith(".local")) return "indexnow: skipped (not the live site)";
  const list = [...new Set(urls)].filter((u) => {
    try {
      return new URL(u).hostname === host;
    } catch {
      return false;
    }
  });
  if (!list.length) return "indexnow: nothing to send";
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key, keyLocation: `${siteUrl}/indexnow.txt`, urlList: list.slice(0, 1000) }),
    signal: AbortSignal.timeout(15_000),
  });
  // 200 = received, 202 = accepted (key check pending). Anything else is worth seeing in the report.
  return res.ok ? `indexnow: sent ${list.length} URL(s) (HTTP ${res.status})` : `indexnow: HTTP ${res.status}`;
}

/** Posts that went live since the last scheduler run (published now, scheduled, or by the auto-blog). */
export async function pingNewPosts(since: Date): Promise<string> {
  if (!db) return "indexnow: no database";
  const now = new Date();
  const from = Number.isNaN(since.getTime()) || since > now ? new Date(now.getTime() - 10 * 60_000) : since;
  const live = await db
    .select({ slug: schema.posts.slug })
    .from(schema.posts)
    .where(and(eq(schema.posts.published, true), gt(schema.posts.publishedAt, from), lte(schema.posts.publishedAt, now)));
  if (!live.length) return "indexnow: no new posts";
  return announcePosts(live.map((p) => p.slug));
}

/**
 * Tells search engines about these posts right now: Bing & co. via IndexNow AND Bing's Submission API,
 * Google via a sitemap resubmit (each reported; one failing doesn't stop the others). Called the moment a
 * post is published or edited, and by the scheduler for posts whose scheduled time just arrived.
 */
export async function announcePosts(slugs: string[]): Promise<string> {
  if (!slugs.length) return "indexnow: nothing to send";
  // A post also changes the blog list and the home page (latest posts).
  return announcePages([...slugs.map((s) => `/blog/${s}`), "/blog", "/"], true);
}

/**
 * WebSub (PubSubHubbub): tells Google's public hub that the RSS feed changed, so everything subscribed to it —
 * Google, feed readers, Superfeedr-based news apps and AI tools that follow feeds — gets the new post pushed
 * within minutes instead of waiting for its next poll.
 */
export async function pingWebSub(feedUrl: string): Promise<string> {
  const host = new URL(feedUrl).hostname;
  if (process.env.NODE_ENV !== "production" || host === "localhost" || host.endsWith(".local")) return "websub: skipped (not the live site)";
  const res = await fetch("https://pubsubhubbub.appspot.com/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ "hub.mode": "publish", "hub.url": feedUrl }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.status === 204 || res.ok ? "websub: hub notified" : `websub: HTTP ${res.status}`;
}

/**
 * Tells every search engine with a submission route about these pages right now (paths like "/" or
 * "/experience"): IndexNow (Bing, Yandex, Naver, Seznam, Yep), Bing's Submission API, and a Google sitemap
 * resubmit. Each is reported; one failing doesn't stop the others. ChatGPT search / Copilot / DuckDuckGo use
 * Bing's index and Gemini uses Google's, so this reaches them too.
 */
export async function announcePages(paths: string[], withFeed = false): Promise<string> {
  if (!paths.length) return "search: nothing to send";
  const { siteUrl } = await getSeo();
  const pages = [...new Set(paths.map((p) => (p === "/" ? siteUrl : `${siteUrl}${p}`)))];
  const [indexnow, bingApi, google, websub] = await Promise.all([
    pingIndexNow(withFeed ? [...pages, `${siteUrl}/blog/feed.xml`] : pages).catch((e) => `indexnow: ${(e as Error).message}`),
    submitUrlsToBing(pages).catch((e) => `bing api: ${(e as Error).message}`),
    submitSitemapToGoogle().catch((e) => `google: ${(e as Error).message}`),
    withFeed ? pingWebSub(`${siteUrl}/blog/feed.xml`).catch((e) => `websub: ${(e as Error).message}`) : Promise.resolve(""),
  ]);
  return [indexnow, bingApi, google, websub].filter(Boolean).join(" · ");
}

/**
 * Once a day: every page that changed since the last daily run (posts edited or published, home / experience
 * content) is sent again to Bing & co., Google re-reads the sitemap, and pages Bing still hasn't crawled are
 * resubmitted. Nothing changed → only the Google sitemap resubmit and the Bing catch-up run.
 */
export async function dailySearchRefresh(since: Date): Promise<string> {
  const from = Number.isNaN(since.getTime()) ? new Date(Date.now() - 26 * 3_600_000) : since;
  const report: string[] = [];
  if (db) {
    const now = new Date();
    const posts = await db
      .select({ slug: schema.posts.slug })
      .from(schema.posts)
      .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, now), gt(schema.posts.updatedAt, from)));
    const site = await getSiteUpdatedAt();
    const paths = posts.map((p) => `/blog/${p.slug}`);
    if (paths.length) paths.push("/blog", "/");
    if (site.home && new Date(site.home) > from) paths.push("/");
    if (site.experience && new Date(site.experience) > from) paths.push("/experience");
    if (site.work && new Date(site.work) > from) paths.push("/work");
    report.push(paths.length ? `changed pages (${new Set(paths).size}): ${await announcePages(paths)}` : `no pages changed · ${await submitSitemapToGoogle().catch((e) => `google: ${(e as Error).message}`)}`);
  }
  report.push(await bingDailyCatchUp().catch((e) => `bing catch-up: ${(e as Error).message}`));
  return `daily search refresh: ${report.join(" · ")}`;
}
