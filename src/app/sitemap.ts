import type { MetadataRoute } from "next";
import { getPublishedPosts } from "@/lib/content";
import { getSeo } from "@/lib/seo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ siteUrl }, posts] = await Promise.all([getSeo(), getPublishedPosts()]);
  const latest = posts[0]?.publishedAt;
  return [
    { url: siteUrl, changeFrequency: "monthly", priority: 1, images: [`${siteUrl}/me.png`] },
    { url: `${siteUrl}/blog`, changeFrequency: "weekly", priority: 0.8, ...(latest && { lastModified: latest }) },
    { url: `${siteUrl}/experience`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/contact`, changeFrequency: "yearly", priority: 0.6 },
    ...posts.map((p) => ({
      url: `${siteUrl}/blog/${p.slug}`,
      lastModified: p.publishedAt,
      changeFrequency: "monthly" as const,
      priority: 0.7,
      ...(p.coverUrl && { images: [p.coverUrl] }),
    })),
  ];
}
