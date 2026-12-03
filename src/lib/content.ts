/**
 * Public content readers. Cached with "use cache" + tags; admin actions call updateTag() to refresh.
 * Every reader falls back to the static content in data.ts if the database isn't connected,
 * is empty, or errors — so the site never goes blank.
 */
import { and, asc, desc, eq, getTableColumns, like, lte, max, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db, schema } from "@/db";
import { jobs as staticJobs, projectKind, projects as staticProjects, type Job, type Project } from "./data";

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

/**
 * A post WITHOUT its Markdown body — everything a card, list, feed, sitemap or "not found" page needs.
 * Article bodies are large; only the single-post page (getPostContent) should ever fetch one.
 */
export type PostSummary = Omit<Post, "content">;

/** Word count → reading time, cheap enough to run on a summary (uses the stored word count). */
export const readingMinutes = (md: string) => Math.max(1, Math.round(md.trim().split(/\s+/).length / 220));

/** Columns every list/card needs — `content` is deliberately absent. */
const SUMMARY_COLUMNS = {
  id: schema.posts.id,
  slug: schema.posts.slug,
  title: schema.posts.title,
  excerpt: schema.posts.excerpt,
  coverUrl: schema.posts.coverUrl,
  tags: schema.posts.tags,
  publishedAt: schema.posts.publishedAt,
  createdAt: schema.posts.createdAt,
  updatedAt: schema.posts.updatedAt,
  // Approximate words from the body length, without shipping the body itself.
  wordCount: sql<number>`array_length(regexp_split_to_array(coalesce(${schema.posts.content}, ''), '\\s+'), 1)`.mapWith(Number),
};

function toSummary(r: {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverUrl: string | null;
  tags: string[];
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  wordCount: number | null;
}): PostSummary {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    coverUrl: r.coverUrl,
    tags: r.tags,
    publishedAt: (r.publishedAt ?? r.createdAt).toISOString(),
    updatedAt: new Date(Math.max((r.publishedAt ?? r.createdAt).getTime(), r.updatedAt.getTime())).toISOString(),
    readingMinutes: Math.max(1, Math.round((r.wordCount ?? 0) / 220)),
  };
}

function toPost(r: typeof schema.posts.$inferSelect): Post {
  return {
    ...toSummary({ ...r, wordCount: null }),
    readingMinutes: readingMinutes(r.content),
    content: r.content,
  };
}

/**
 * When the content of the home and experience pages last changed: profile / social / status / SEO settings,
 * projects or work history (ISO; null if unknown). `work` is the /work page (projects + profile). Used for the sitemap's lastmod and the daily search refresh.
 */
export async function getSiteUpdatedAt(): Promise<{ home: string | null; experience: string | null; work: string | null }> {
  "use cache";
  cacheLife("content");
  cacheTag(TAGS.projects, TAGS.jobs, "settings");
  if (!db) return { home: null, experience: null, work: null };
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
    return { home: latest(p?.at, j?.at, s?.at), experience: latest(j?.at, s?.at), work: latest(p?.at, s?.at) };
  } catch (err) {
    console.error("[content] site updated", err);
    cacheLife("seconds"); // a database error isn't "no dates" — retry soon
    return { home: null, experience: null, work: null };
  }
}

/**
 * Published posts as summaries (no Markdown body) — the default for lists, feeds, the sitemap,
 * the 404 page and the AI knowledge prompt. Article text is fetched only by getPostContent().
 */
export async function getPublishedPosts(): Promise<PostSummary[]> {
  "use cache";
  cacheLife("blog");
  cacheTag(TAGS.posts);
  if (!db) return [];
  try {
    const rows = await db
      .select(SUMMARY_COLUMNS)
      .from(schema.posts)
      .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))
      .orderBy(desc(schema.posts.publishedAt));
    return rows.map(toSummary);
  } catch (err) {
    console.error("[content] posts", err);
    // A database error isn't "no posts": cache the empty list for seconds only, so the blog and the
    // home page recover as soon as the database is back instead of staying empty for hours.
    cacheLife("seconds");
    return [];
  }
}

/**
 * Every published post WITH its body — only for /llms-full.txt, which deliberately inlines them all.
 */
export async function getPostsWithContent(): Promise<Post[]> {
  "use cache";
  cacheLife("content");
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
    console.error("[content] posts with content", err);
    cacheLife("seconds");
    return [];
  }
}

export async function getPostBySlug(slug: string): Promise<Post | null> {
  "use cache";
  cacheLife("blog");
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
    // Not "no such post": rethrow, so the last good cached copy keeps being served (stale-while-revalidate)
    // and, without one, the visitor gets a temporary error page — never a 404 that tells search engines
    // the article is gone.
    throw new Error(`Couldn't load the post "${slug}" (database unavailable).`, { cause: err });
  }
}

export async function getProjects(): Promise<Project[]> {
  "use cache";
  cacheTag(TAGS.projects);
  // One cacheLife per branch: real data is kept for hours, a fallback (no / failing database) only for
  // seconds — otherwise a brief database error leaves the built-in projects on the site for hours.
  if (!db) {
    cacheLife("content");
    return staticProjects;
  }
  try {
    // Everything but the case study text (long, and only needed on its own page).
    const { caseStudy, ...cols } = getTableColumns(schema.projects);
    const rows = await db
      .select({ ...cols, hasCaseStudy: sql<boolean>`length(trim(${caseStudy})) > 0` })
      .from(schema.projects)
      .where(eq(schema.projects.visible, true))
      .orderBy(asc(schema.projects.sortOrder), asc(schema.projects.id));
    cacheLife("content");
    if (rows.length === 0) return staticProjects;
    return rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      tag: r.tag,
      role: r.role,
      desc: r.description,
      features: r.features,
      learned: r.learned,
      stack: r.stack,
      image: r.imageUrl || "/work/skillup.png",
      live: r.liveUrl,
      client: r.clientUrl,
      server: r.serverUrl,
      preview: r.previewUrl,
      accent: r.accent,
      featured: r.featured,
      hasCaseStudy: Boolean(r.hasCaseStudy),
      sales: r.sales,
    }));
  } catch (err) {
    console.error("[content] projects", err);
    cacheLife("seconds");
    return staticProjects;
  }
}

export type ProjectDetail = { project: Project; /** Case study Markdown; "" if none. */ content: string; updatedAt: string; createdAt: string };

/** A visible project for its /work/<slug> detail page, with its case study if it has one (null if hidden or unknown). */
export async function getProjectDetail(slug: string): Promise<ProjectDetail | null> {
  "use cache";
  cacheTag(TAGS.projects, `project:${slug}`);
  if (!db) {
    cacheLife("content");
    return null;
  }
  try {
    const [r] = await db
      .select()
      .from(schema.projects)
      .where(and(eq(schema.projects.slug, slug), eq(schema.projects.visible, true)))
      .limit(1);
    cacheLife("content");
    if (!r) return null;
    const project = (await getProjects()).find((p) => p.slug === slug);
    if (!project) return null;
    return { project, content: r.caseStudy.trim(), updatedAt: r.updatedAt.toISOString(), createdAt: r.createdAt.toISOString() };
  } catch (err) {
    console.error("[content] project detail", err);
    cacheLife("seconds"); // a database error isn't "no such project" — retry soon
    return null;
  }
}

/**
 * /work's order: full-stack apps first, in the admin's "Order" (so I decide which leads), then the
 * templates best-selling first, ties keeping "Order".
 */
export async function getWorkProjects(): Promise<Project[]> {
  const all = await getProjects(); // cached, sorted by "Order" then id; sort() below is stable
  const apps = all.filter((p) => projectKind(p) === "fullstack");
  const templates = all.filter((p) => projectKind(p) !== "fullstack").sort((a, b) => (b.sales ?? 0) - (a.sales ?? 0));
  return [...apps, ...templates];
}

/** How many projects the home page's "Selected work" shows (picked in the admin with "Featured"). */
export const FEATURED_MAX = 5;

/**
 * The home page's top 5: projects pinned in the admin ("Pin to home", the `featured` flag) come first, by
 * "Order"; the remaining slots go to the best sellers (most marketplace sales), then to the next projects
 * by "Order" so the section is never short. /work lists every visible project.
 */
export async function getFeaturedProjects(): Promise<Project[]> {
  const all = await getProjects(); // visible, in "Order" sequence
  const pinned = all.filter((p) => p.featured).slice(0, FEATURED_MAX);
  const rest = all.filter((p) => !p.featured).sort((a, b) => (b.sales ?? 0) - (a.sales ?? 0)); // stable: ties keep "Order"
  return [...pinned, ...rest].slice(0, FEATURED_MAX);
}

export async function getJobs(): Promise<Job[]> {
  "use cache";
  cacheLife("content");
  cacheTag(TAGS.jobs);
  if (!db) return staticJobs;
  try {
    const rows = await db.select().from(schema.jobs).orderBy(asc(schema.jobs.sortOrder), desc(schema.jobs.start));
    if (rows.length === 0) return staticJobs;
    return rows.map((r) => ({
      title: r.title,
      company: r.company,
      monogram: r.monogram || r.company.slice(0, 2).toUpperCase(),
      logo: r.logo,
      type: r.type,
      mode: r.mode,
      location: r.location,
      start: r.start,
      end: r.end,
      summary: r.summary,
      highlights: r.highlights,
      stack: r.stack,
      products: r.products,
    }));
  } catch (err) {
    console.error("[content] jobs", err);
    cacheLife("seconds");
    return staticJobs;
  }
}
