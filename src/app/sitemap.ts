import type { MetadataRoute } from "next";
import { getProjects, getPublishedPosts, getSiteUpdatedAt } from "@/lib/content";
import { getSeo } from "@/lib/seo";

/**
 * Every public page (home, about, services, work and every project page, blog, experience, contact, testimonial, privacy and all published posts).
 * Not listed on purpose: the admin area (kept invisible) and /files/… share links (private, noindex).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ siteUrl }, posts, site, projects] = await Promise.all([getSeo(), getPublishedPosts(), getSiteUpdatedAt(), getProjects()]);
  const shots = projects.map((p) => (p.image.startsWith("/") ? `${siteUrl}${p.image}` : p.image));
  const latest = posts.map((p) => p.updatedAt).sort().at(-1);
  // The home page also lists the latest posts, so a new post changes it too.
  const home = [site.home, latest].filter(Boolean).sort().at(-1);
  return [
    { url: siteUrl, changeFrequency: "weekly", priority: 1, images: [`${siteUrl}/me.png`], ...(home && { lastModified: home }) },
    { url: `${siteUrl}/work`, changeFrequency: "monthly", priority: 0.9, images: shots, ...(site.work && { lastModified: site.work }) },
    { url: `${siteUrl}/about`, changeFrequency: "monthly", priority: 0.9, images: [`${siteUrl}/me.png`] },
    { url: `${siteUrl}/blog`, changeFrequency: "daily", priority: 0.8, ...(latest && { lastModified: latest }) },
    { url: `${siteUrl}/services`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${siteUrl}/experience`, changeFrequency: "monthly", priority: 0.8, ...(site.experience && { lastModified: site.experience }) },
    { url: `${siteUrl}/contact`, changeFrequency: "yearly", priority: 0.6 },
    { url: `${siteUrl}/testimonial`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${siteUrl}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    // Every visible project has a detail page; the ones with a case study rank a little higher.
    ...projects.map((p) => ({
        url: `${siteUrl}/work/${p.slug}`,
        changeFrequency: "monthly" as const,
        priority: p.hasCaseStudy ? 0.8 : 0.6,
        images: [p.image.startsWith("/") ? `${siteUrl}${p.image}` : p.image],
        ...(site.work && { lastModified: site.work }),
      })),
    ...posts.map((p) => ({
      url: `${siteUrl}/blog/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.7,
      ...(p.coverUrl && { images: [p.coverUrl] }),
    })),
  ];
}
