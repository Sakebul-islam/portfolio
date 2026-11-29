import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db, schema } from "@/db";
import { TAGS } from "./content";
import { auditPosts, type PostAudit } from "./seo-audit";
import { getSetting } from "./settings";

/**
 * The SEO Doctor's data, computed once and cached under the `posts` tag.
 *
 * The audit needs each post's Markdown body (word count, headings, links, images, keyword-in-intro), so it
 * is one of the few genuine full-content reads. It is OWNER-ONLY, but it was being recomputed on every
 * dashboard load and every SEO-page visit. Caching it means the blog content crosses the wire once per cache
 * window (and again only when a post is saved, which calls updateTag(TAGS.posts)).
 */
export async function getPostAudits(): Promise<PostAudit[]> {
  "use cache";
  cacheLife("content");
  cacheTag(TAGS.posts);
  if (!db) return [];
  const [rows, siteUrl] = await Promise.all([
    db
      .select({
        id: schema.posts.id,
        slug: schema.posts.slug,
        title: schema.posts.title,
        excerpt: schema.posts.excerpt,
        content: schema.posts.content,
        coverUrl: schema.posts.coverUrl,
        tags: schema.posts.tags,
        published: schema.posts.published,
        publishedAt: schema.posts.publishedAt,
      })
      .from(schema.posts),
    getSetting("seo.siteUrl"),
  ]);
  return auditPosts(rows, { siteUrl });
}
