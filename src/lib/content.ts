/**
 * Public content readers. Cached with "use cache" + tags; admin actions call updateTag() to refresh.
 * Every reader falls back to the static content in data.ts if the database isn't connected,
 * is empty, or errors — so the site never goes blank.
 */
import { and, arrayContains, asc, count, desc, eq, getTableColumns, ilike, like, lte, max, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db, schema } from "@/db";
import { BLOG_PAGE_SIZE, BLOG_QUERY_MAX } from "./blog";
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

/* ------------------------------------------------------------------ */
/* Blog index: server-side pagination                                  */
/* ------------------------------------------------------------------ */

export type BlogTag = { name: string; n: number };
export type PostsPage = {
  /** The featured card (newest post) — only on page 1 of the unfiltered list. */
  featured: PostSummary | null;
  items: PostSummary[];
  /** Posts matching the filter (featured included). */
  total: number;
  page: number;
  pages: number;
  /** The database failed — show "unavailable", don't 404 or index an empty list. */
  error?: true;
};

const isPublished = () => and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date()));

/** Every tag on a published post with how many posts use it, most used first. One small aggregate query. */
export async function getBlogTags(): Promise<BlogTag[]> {
  "use cache";
  cacheLife("blog");
  cacheTag(TAGS.posts);
  if (!db) return [];
  try {
    const res = await db.execute<{ name: string; n: number }>(sql`
      select t as name, count(distinct ${schema.posts.id})::int as n
      from ${schema.posts}, unnest(${schema.posts.tags}) as t
      where ${schema.posts.published} = true and ${schema.posts.publishedAt} <= now()
      group by t
      order by n desc, t asc`);
    return res.rows.map((r) => ({ name: String(r.name), n: Number(r.n) }));
  } catch (err) {
    console.error("[content] blog tags", err);
    cacheLife("seconds");
    return [];
  }
}

/** `%text%` for ILIKE, with the wildcard characters in the visitor's text escaped so they match literally. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * One page of published posts, filtered by tag and/or search text. Only LIMIT rows are read; the count runs in
 * parallel. Order is newest first with the id as a tie-breaker, so pages never overlap or skip a post.
 * Callers pass already-validated input (see the /blog page).
 */
async function queryPostsPage(page: number, tag: string | null, q: string): Promise<PostsPage> {
  if (!db) return { featured: null, items: [], total: 0, page: 1, pages: 1 };
  const where = and(
    isPublished(),
    tag ? arrayContains(schema.posts.tags, [tag]) : undefined,
    q
      ? or(
          ilike(schema.posts.title, likePattern(q)),
          ilike(schema.posts.excerpt, likePattern(q)),
          sql`array_to_string(${schema.posts.tags}, ' ') ilike ${likePattern(q)}`,
        )
      : undefined,
  );
  // Page 1 of the plain list leads with a featured card, so later pages start one post further on.
  const lead = !tag && !q ? 1 : 0;
  const offset = page === 1 ? 0 : lead + (page - 1) * BLOG_PAGE_SIZE;
  const limit = page === 1 ? lead + BLOG_PAGE_SIZE : BLOG_PAGE_SIZE;

  const [rows, [{ total }]] = await Promise.all([
    db
      .select(SUMMARY_COLUMNS)
      .from(schema.posts)
      .where(where)
      .orderBy(desc(schema.posts.publishedAt), desc(schema.posts.id))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(schema.posts).where(where),
  ]);
  const posts = rows.map(toSummary);
  const pages = Math.max(1, Math.ceil(Math.max(0, total - lead) / BLOG_PAGE_SIZE));
  const featured = page === 1 && lead ? (posts.shift() ?? null) : null;
  return { featured, items: posts, total, page, pages };
}

/** A page of the plain or tag-filtered list — cached (tags are checked against the real tag list first, so the cache can't be flooded). */
export async function getPostsPage(page: number, tag: string | null): Promise<PostsPage> {
  "use cache";
  cacheLife("blog");
  cacheTag(TAGS.posts);
  try {
    return await queryPostsPage(page, tag, "");
  } catch (err) {
    console.error("[content] posts page", err);
    cacheLife("seconds");
    return { featured: null, items: [], total: 0, page, pages: 1, error: true };
  }
}

/** A page of search results. Deliberately NOT cached: free text would let anyone fill the cache with junk keys. */
export async function searchPostsPage(page: number, tag: string | null, q: string): Promise<PostsPage> {
  return queryPostsPage(page, tag, q.slice(0, BLOG_QUERY_MAX));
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
