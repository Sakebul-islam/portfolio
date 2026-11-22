import "server-only";
import { createHmac } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSeo } from "./seo";
import { submitSitemapToGoogle } from "./google-search-console";
import { submitUrlsToBing } from "./bing-webmaster";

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
  const { siteUrl } = await getSeo();
  const pages = [...slugs.map((s) => `${siteUrl}/blog/${s}`), `${siteUrl}/blog`];
  const [indexnow, bingApi, google] = await Promise.all([
    pingIndexNow([...pages, `${siteUrl}/blog/feed.xml`]).catch((e) => `indexnow: ${(e as Error).message}`),
    submitUrlsToBing(pages).catch((e) => `bing api: ${(e as Error).message}`),
    submitSitemapToGoogle().catch((e) => `google: ${(e as Error).message}`),
  ]);
  return `${indexnow} · ${bingApi} · ${google}`;
}
