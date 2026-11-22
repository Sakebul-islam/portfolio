import CtaBanner from "@/components/CtaBanner";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { getPublishedPosts } from "@/lib/content";
import BlogIndex from "@/components/BlogIndex";
import SubscribeBox from "@/components/SubscribeBox";
import { getSeo, ldJson } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Blog",
  description: "Notes on frontend craft, Next.js and my journey into AI-driven software engineering — by Sakebul Islam.",
  alternates: { canonical: "/blog" },
};

export default async function BlogPage() {
  const [posts, { siteUrl }] = await Promise.all([getPublishedPosts(), getSeo()]);
  // schema.org Blog with its posts — helps search engines and AI assistants find and attribute every article.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Blog",
    "@id": `${siteUrl}/blog#blog`,
    url: `${siteUrl}/blog`,
    name: "Sakebul Islam — Blog",
    description: metadata.description,
    inLanguage: "en",
    author: { "@id": `${siteUrl}/#person` },
    publisher: { "@id": `${siteUrl}/#person` },
    isPartOf: { "@id": `${siteUrl}/#website` },
    blogPost: posts.slice(0, 50).map((p) => ({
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
  return (
    <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
    <main className="page-glow mx-auto max-w-[1400px] px-5 pt-36 pb-20 sm:px-8">
      <Breadcrumbs items={[{ label: "Blog" }]} />
      <p className="label mt-8">Blog · {posts.length} article{posts.length === 1 ? "" : "s"}</p>
      <h1 className="mt-6 max-w-4xl text-[clamp(2.8rem,7vw,6.5rem)] leading-[0.92] font-medium tracking-[-0.045em]">
        Notes on building <span className="serif text-volt">for the web.</span>
      </h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-dim text-pretty">
        Frontend craft, Next.js patterns, and what I&apos;m learning on the road to AI-driven engineering.
      </p>
      <div className="mt-16">
        {posts.length ? (
          <BlogIndex posts={posts.map((p) => ({ ...p, content: "" /* cards don't need the full article text */ }))} />
        ) : (
          <p className="rounded-2xl border border-dashed border-line p-12 text-center text-dim">
            The first article is on its way — check back soon.
          </p>
        )}
      </div>
      <SubscribeBox source="blog" className="mt-16" />
    </main>
    <CtaBanner />
    </>
  );
}
