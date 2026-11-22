import CtaBanner from "@/components/CtaBanner";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import { canOptimize } from "@/lib/images";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getPostBySlug, getPublishedPosts } from "@/lib/content";
import Markdown from "@/components/Markdown";
import { getSeo, ldJson } from "@/lib/seo";
import { getProfile } from "@/lib/settings";
import { extractFaq, extractSources, extractTakeaways } from "@/lib/post-seo";
import { fmtDate } from "@/components/PostCard";
import ShareButtons from "@/components/ShareButtons";
import AuthorAvatar from "@/components/AuthorAvatar";
import SubscribeBox from "@/components/SubscribeBox";

// Pre-render every published post. Cache Components needs at least one entry,
// so a placeholder is returned (and 404s) when there are no posts yet.
export async function generateStaticParams() {
  const posts = await getPublishedPosts();
  return posts.length ? posts.map((p) => ({ slug: p.slug })) : [{ slug: "__placeholder__" }];
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return { title: "Not found" };
  const { siteUrl } = await getSeo();
  return {
    title: post.title,
    description: post.excerpt,
    keywords: post.tags,
    authors: [{ name: "Sakebul Islam", url: siteUrl }],
    alternates: { canonical: `/blog/${post.slug}`, types: { "application/rss+xml": "/blog/feed.xml" } },
    openGraph: {
      type: "article",
      url: `/blog/${post.slug}`,
      title: post.title,
      description: post.excerpt,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: [siteUrl],
      section: post.tags[0],
      tags: post.tags,
    },
    twitter: { card: "summary_large_image", title: post.title, description: post.excerpt },
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  };
}

async function Article({ params }: Pick<PageProps<"/blog/[slug]">, "params">) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) notFound();

  const all = await getPublishedPosts();
  const i = all.findIndex((p) => p.slug === post.slug);
  const newer = i > 0 ? all[i - 1] : null;
  const older = i >= 0 && i < all.length - 1 ? all[i + 1] : null;

  const [{ siteUrl }, profile] = await Promise.all([getSeo(), getProfile()]);
  const url = `${siteUrl}/blog/${post.slug}`;
  // GEO: the facts AI assistants and rich results read — FAQ, the sources the post cites, its key takeaways.
  const faq = extractFaq(post.content);
  const citations = extractSources(post.content);
  const takeaways = extractTakeaways(post.content);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#article`,
        mainEntityOfPage: url,
        url,
        headline: post.title,
        description: post.excerpt,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        inLanguage: "en",
        keywords: post.tags.join(", "),
        wordCount: post.content.trim().split(/\s+/).length,
        timeRequired: `PT${post.readingMinutes}M`,
        ...(post.tags[0] && { articleSection: post.tags[0] }),
        about: post.tags.map((t) => ({ "@type": "Thing", name: t })),
        ...(takeaways.length && { abstract: takeaways.join(" ") }),
        ...(citations.length && { citation: citations.map((c) => ({ "@type": "CreativeWork", name: c.name, url: c.url })) }),
        image: post.coverUrl ? [post.coverUrl, `${url}/opengraph-image`] : `${url}/opengraph-image`,
        author: {
          "@type": "Person",
          "@id": `${siteUrl}/#person`,
          name: "Sakebul Islam",
          url: siteUrl,
          image: `${siteUrl}/author.jpg`,
          jobTitle: profile.role,
          sameAs: profile.socials.map((x) => x.href),
        },
        publisher: { "@type": "Person", "@id": `${siteUrl}/#person`, name: "Sakebul Islam" },
        isPartOf: { "@type": "Blog", "@id": `${siteUrl}/blog#blog`, name: "Sakebul Islam — Blog", url: `${siteUrl}/blog` },
      },
      ...(faq.length
        ? [
            {
              "@type": "FAQPage",
              "@id": `${url}#faq`,
              url,
              isPartOf: { "@id": `${url}#article` },
              mainEntity: faq.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
            },
          ]
        : []),
    ],
  };

  return (
    <main className="page-glow px-5 pt-32 sm:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      {/* Header uses the same width as the cover image, so both line up edge to edge. */}
      <article className="mx-auto max-w-5xl">
        <Breadcrumbs items={[{ label: "Blog", href: "/blog" }, { label: post.title }]} />

        <div className="mt-10 flex flex-wrap gap-2">
          {post.tags.map((t) => (
            <span key={t} className="rounded-full border border-volt/30 bg-volt/10 px-3 py-1 text-xs text-volt">
              {t}
            </span>
          ))}
        </div>
        <h1 className="mt-5 max-w-[22ch] text-[clamp(2.2rem,5.2vw,4.5rem)] leading-[1.02] font-medium tracking-[-0.035em] text-balance">{post.title}</h1>
        {post.excerpt && <p className="mt-6 max-w-3xl text-xl leading-relaxed text-dim text-pretty">{post.excerpt}</p>}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-y border-line py-4">
          <div className="flex items-center gap-3">
            <AuthorAvatar className="size-11" priority />
            <div className="leading-tight">
              <p className="text-sm font-medium">Sakebul Islam</p>
              <p className="font-mono text-xs text-dim">
                <time dateTime={post.publishedAt}>{fmtDate(post.publishedAt)}</time> · {post.readingMinutes} min read
              </p>
            </div>
          </div>
          <ShareButtons title={post.title} path={`/blog/${post.slug}`} />
        </div>
      </article>

      {post.coverUrl && (
        <div className="relative mx-auto mt-10 aspect-[16/9] max-w-5xl overflow-hidden rounded-2xl border border-line">
          <Image src={post.coverUrl}
                unoptimized={!canOptimize(post.coverUrl)} alt={post.title} fill preload sizes="(min-width:1024px) 1024px, 100vw" className="object-cover" />
        </div>
      )}

      <div className="mx-auto mt-12 max-w-3xl">
        <Markdown className="prose-lg">{post.content}</Markdown>
        <SubscribeBox source={`post:${post.slug}`} className="mt-16" />


        {(newer || older) && (
          <nav className="mt-16 grid gap-4 sm:grid-cols-2" aria-label="More articles">
            {older ? (
              <Link href={`/blog/${older.slug}`} className="group rounded-xl border border-line bg-ink-2 p-5 transition hover:-translate-y-0.5 hover:border-volt/40">
                <span className="flex items-center gap-1.5 text-xs text-dim">
                  <ArrowLeft className="size-3.5" /> Previous
                </span>
                <span className="mt-2 block font-medium group-hover:text-volt">{older.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {newer && (
              <Link href={`/blog/${newer.slug}`} className="group rounded-2xl border border-line p-5 text-right transition hover:border-volt/40">
                <span className="flex items-center justify-end gap-1.5 text-xs text-dim">
                  Next <ArrowRight className="size-3.5" />
                </span>
                <span className="mt-2 block font-medium group-hover:text-volt">{newer.title}</span>
              </Link>
            )}
          </nav>
        )}
      </div>
      <div className="mt-24 -mx-5 sm:-mx-8">
        <CtaBanner
          eyebrow="Enjoyed this?"
          title={
            <>
              Enjoyed the read? <span className="serif text-volt">Let&apos;s work together.</span>
            </>
          }
        />
      </div>
    </main>
  );
}

function ArticleSkeleton() {
  return (
    <main className="px-5 pt-32 sm:px-8">
      <div className="mx-auto max-w-3xl animate-pulse space-y-5">
        <div className="h-4 w-28 rounded bg-ink-3" />
        <div className="h-14 w-full rounded-lg bg-ink-3" />
        <div className="h-6 w-2/3 rounded bg-ink-3" />
        <div className="h-16 w-full rounded-xl bg-ink-2" />
        <div className="h-64 w-full rounded-2xl bg-ink-2" />
      </div>
    </main>
  );
}

export default function PostPage({ params }: PageProps<"/blog/[slug]">) {
  return (
    <Suspense fallback={<ArticleSkeleton />}>
      <Article params={params} />
    </Suspense>
  );
}
