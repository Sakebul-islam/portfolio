/**
 * Public content readers. Cached with "use cache" + tags; admin actions call updateTag() to refresh.
 * Every reader falls back to the static content in data.ts if the database isn't connected,
 * is empty, or errors — so the site never goes blank.
 */
import { and, asc, desc, eq, like, lte, max, or } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db, schema } from "@/db";
import { jobs as staticJobs, projects as staticProjects, type Job, type Project } from "./data";

export const TAGS = { posts: "posts", projects: "projects", jobs: "jobs" } as const;

export type Post = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverUrl: string | null;
  tags: string[];
  publishedAt: string; // ISO
  /** Last edit (ISO) — never earlier than publishedAt. */
  updatedAt: string;
  readingMinutes: number;
};

export const readingMinutes = (md: string) => Math.max(1, Math.round(md.trim().split(/\s+/).length / 220));

function toPost(r: typeof schema.posts.$inferSelect): Post {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    content: r.content,
    coverUrl: r.coverUrl,
    tags: r.tags,
    publishedAt: (r.publishedAt ?? r.createdAt).toISOString(),
    updatedAt: new Date(Math.max((r.publishedAt ?? r.createdAt).getTime(), r.updatedAt.getTime())).toISOString(),
    readingMinutes: readingMinutes(r.content),
  };
}

/**
 * When the content of the home and experience pages last changed: profile / social / status / SEO settings,
 * projects or work history (ISO; null if unknown). Used for the sitemap's lastmod and the daily search refresh.
 */
export async function getSiteUpdatedAt(): Promise<{ home: string | null; experience: string | null }> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.projects, TAGS.jobs, "settings");
  if (!db) return { home: null, experience: null };
  try {
    const [[p], [j], [s]] = await Promise.all([
      db.select({ at: max(schema.projects.updatedAt) }).from(schema.projects),
      db.select({ at: max(schema.jobs.updatedAt) }).from(schema.jobs),
      db
        .select({ at: max(schema.settings.updatedAt) })
        .from(schema.settings)
        .where(or(like(schema.settings.key, "profile.%"), like(schema.settings.key, "social.%"), like(schema.settings.key, "status.%"), like(schema.settings.key, "seo.title"), like(schema.settings.key, "seo.description"))),
    ]);
    const latest = (...d: (Date | null | undefined)[]) => {
      const t = Math.max(...d.map((x) => (x ? new Date(x).getTime() : 0)));
      return t > 0 ? new Date(t).toISOString() : null;
    };
    return { home: latest(p?.at, j?.at, s?.at), experience: latest(j?.at, s?.at) };
  } catch (err) {
    console.error("[content] site updated", err);
    return { home: null, experience: null };
  }
}

export async function getPublishedPosts(): Promise<Post[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.posts);
  if (!db) return [];
  try {
    const rows = await db
      .select()
      .from(schema.posts)
      .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))
      .orderBy(desc(schema.posts.publishedAt));
    return rows.map(toPost);
  } catch (err) {
    console.error("[content] posts", err);
    return [];
  }
}

export async function getPostBySlug(slug: string): Promise<Post | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.posts, `post:${slug}`);
  if (!db) return null;
  try {
    const [row] = await db
      .select()
      .from(schema.posts)
      // Scheduled posts (publish time in the future) stay hidden until their time —
      // the scheduler refreshes `post:${slug}` the moment it arrives.
      .where(and(eq(schema.posts.slug, slug), eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))
      .limit(1);
    return row ? toPost(row) : null;
  } catch (err) {
    console.error("[content] post", err);
    return null;
  }
}

export async function getProjects(): Promise<Project[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.projects);
  if (!db) return staticProjects;
  try {
    const rows = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.visible, true))
      .orderBy(asc(schema.projects.sortOrder), asc(schema.projects.id));
    if (rows.length === 0) return staticProjects;
    return rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      tag: r.tag,
      role: r.role,
      desc: r.description,
      features: r.features,
      stack: r.stack,
      image: r.imageUrl || "/work/skillup.png",
      live: r.liveUrl,
      client: r.clientUrl,
      server: r.serverUrl,
      accent: r.accent,
    }));
  } catch (err) {
    console.error("[content] projects", err);
    return staticProjects;
  }
}

export async function getJobs(): Promise<Job[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.jobs);
  if (!db) return staticJobs;
  try {
    const rows = await db.select().from(schema.jobs).orderBy(asc(schema.jobs.sortOrder), desc(schema.jobs.start));
    if (rows.length === 0) return staticJobs;
    return rows.map((r) => ({
      title: r.title,
      company: r.company,
      monogram: r.monogram || r.company.slice(0, 2).toUpperCase(),
      type: r.type,
      mode: r.mode,
      location: r.location,
      start: r.start,
      end: r.end,
      summary: r.summary,
      highlights: r.highlights,
      stack: r.stack,
    }));
  } catch (err) {
    console.error("[content] jobs", err);
    return staticJobs;
  }
}
