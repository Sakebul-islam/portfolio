import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import CtaBanner from "@/components/CtaBanner";
import Breadcrumbs from "@/components/Breadcrumbs";
import BlogIndex from "@/components/BlogIndex";
import SubscribeBox from "@/components/SubscribeBox";
import { getBlogTags, getPostsPage, searchPostsPage, type BlogTag, type PostsPage } from "@/lib/content";
import { BLOG_MAX_PAGE, BLOG_QUERY_MAX, blogHref } from "@/lib/blog";
import { cleanText, ipFromHeaders, rateLimit } from "@/lib/security";
import { getSeo, ldJson } from "@/lib/seo";

const DESCRIPTION = "Notes on full-stack web development, Next.js and my journey into AI-driven software engineering — by Sakebul Islam.";

type SearchParams = Awaited<PageProps<"/blog">["searchParams"]>;

/** First value of a query parameter (`?a=1&a=2` → "1"), never undefined. */
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * ?page, ?tag and ?q, validated. Shared by the metadata and the list so both always agree.
 * page: "" → 1, otherwise digits 1…BLOG_MAX_PAGE (NaN = invalid). tag: only a real tag (case-insensitive).
 * q: one line of plain text, invisible/control characters dropped, length-capped.
 */
function parseParams(sp: SearchParams, tags: BlogTag[]) {
  const rawPage = one(sp.page);
  const page = rawPage === "" ? 1 : /^[1-9]\d{0,2}$/.test(rawPage) ? Number(rawPage) : NaN;
  const q = cleanText(one(sp.q).replace(/[\u0000-\u001f\u007f]/g, " "), BLOG_QUERY_MAX);
  const rawTag = one(sp.tag).trim().slice(0, BLOG_QUERY_MAX).toLowerCase();
  const tag = rawTag ? (tags.find((t) => t.name.toLowerCase() === rawTag)?.name ?? null) : null;
  return { page, q, tag, unknownTag: Boolean(rawTag && !tag) };
}

/**
 * Canonical / robots per list state, in <head> (search engines get metadata before the body streams).
 * Search results, unknown topics and a database outage are kept out of the index.
 */
export async function generateMetadata({ searchParams }: PageProps<"/blog">): Promise<Metadata> {
  const [sp, tags, all, { siteUrl }] = await Promise.all([searchParams, getBlogTags(), getPostsPage(1, null), getSeo()]);
  const { page, q, tag, unknownTag } = parseParams(sp, tags);
  const base: Metadata = { title: page > 1 ? `Blog — page ${page}` : "Blog", description: DESCRIPTION };
  if (q || unknownTag || all.error || !Number.isInteger(page)) {
    return { ...base, alternates: { canonical: null }, robots: { index: false, follow: true } };
  }
  return { ...base, alternates: { canonical: `${siteUrl}${blogHref({ tag, page }, false)}` } };
}

/** Searches per visitor per minute (each one is an uncached database query). */
const SEARCH_LIMIT = 30;

export default function BlogPage(props: PageProps<"/blog">) {
  return (
    <>
      <Suspense fallback={null}>
        <BlogJsonLd />
      </Suspense>
      <main className="page-glow mx-auto max-w-[1400px] px-5 pt-36 pb-20 sm:px-8">
        <Breadcrumbs items={[{ label: "Blog" }]} />
        <Suspense fallback={<p className="label mt-8">Blog</p>}>
          <ArticleCount />
        </Suspense>
        <h1 className="mt-6 max-w-4xl text-[clamp(2.8rem,7vw,6.5rem)] leading-[0.92] font-medium tracking-[-0.045em]">
          Notes on building <span className="serif text-volt">for the web.</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-dim text-pretty">
          Full-stack web development, Next.js patterns, and what I&apos;m learning on the road to AI-driven engineering.
        </p>
        <div className="mt-16">
          <Suspense fallback={<ListSkeleton />}>
            <BlogResults searchParams={props.searchParams} />
          </Suspense>
        </div>
        <SubscribeBox source="blog" className="mt-16" />
      </main>
      <CtaBanner />
    </>
  );
}

async function ArticleCount() {
  const { total } = await getPostsPage(1, null);
  return (
    <p className="label mt-8">
      Blog · {total} article{total === 1 ? "" : "s"}
    </p>
  );
}

/** schema.org Blog with the newest posts (the sitemap lists every post). */
async function BlogJsonLd() {
  const [{ featured, items }, { siteUrl }] = await Promise.all([getPostsPage(1, null), getSeo()]);
  const posts = featured ? [featured, ...items] : items;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Blog",
    "@id": `${siteUrl}/blog#blog`,
    url: `${siteUrl}/blog`,
    name: "Sakebul Islam — Blog",
    description: DESCRIPTION,
    inLanguage: "en",
    author: { "@id": `${siteUrl}/#person` },
    publisher: { "@id": `${siteUrl}/#person` },
    isPartOf: { "@id": `${siteUrl}/#website` },
    blogPost: posts.map((p) => ({
      "@type": "BlogPosting",
      "@id": `${siteUrl}/blog/${p.slug}#article`,
      url: `${siteUrl}/blog/${p.slug}`,
      headline: p.title,
      description: p.excerpt,
      datePublished: p.publishedAt,
      dateModified: p.updatedAt,
      ...(p.coverUrl && { image: p.coverUrl }),
      keywords: p.tags.join(", "),
    })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />;
}

/** Reads ?page, ?tag and ?q and renders one page of the list. */
async function BlogResults({ searchParams }: Pick<PageProps<"/blog">, "searchParams">) {
  const [sp, tags, all] = await Promise.all([searchParams, getBlogTags(), getPostsPage(1, null)]);
  const { page, q, tag, unknownTag } = parseParams(sp, tags);
  // Junk page values are already a real 404 in proxy.ts; this is the backstop.
  if (!Number.isInteger(page) || page < 1 || page > BLOG_MAX_PAGE) notFound();

  const empty: PostsPage = { featured: null, items: [], total: 0, page: 1, pages: 1 };
  let data: PostsPage;
  let notice: string | undefined;

  if (all.error) {
    data = empty;
    notice = "Articles can't be loaded right now — please try again in a minute.";
  } else if (unknownTag) {
    data = empty; // unknown topic: show "no articles", don't query
  } else if (q) {
    await connection(); // searches are per-request (rate limit + uncached query)
    const limit = await rateLimit(`blog-search:${ipFromHeaders(await headers())}`, SEARCH_LIMIT, 60);
    if (!limit.ok) {
      data = empty;
      notice = `Too many searches — try again in ${limit.retryAfterSec}s.`;
    } else {
      try {
        data = await searchPostsPage(page, tag, q);
      } catch (err) {
        console.error("[blog] search", err);
        data = empty;
        notice = "Search is unavailable right now — please try again.";
      }
    }
  } else {
    data = page === 1 && !tag ? all : await getPostsPage(page, tag);
    if (data.error) notice = "Articles can't be loaded right now — please try again in a minute.";
  }

  // A page past the end (proxy.ts already 404s these for normal page loads; this covers in-app navigation).
  if (!notice && page > data.pages) notFound();

  return <BlogIndex tags={tags} tag={tag} q={q} data={data} allTotal={all.total} notice={notice} />;
}

function ListSkeleton() {
  return (
    <div aria-hidden className="space-y-12">
      <div className="h-10 w-2/3 animate-pulse rounded-full bg-ink-2" />
      <div className="aspect-[21/9] animate-pulse rounded-[1.75rem] bg-ink-2" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-ink-2" />
        ))}
      </div>
    </div>
  );
}
