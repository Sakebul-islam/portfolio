import type { Metadata } from "next";
import NotFoundView from "@/components/NotFoundView";
import { getPublishedPosts } from "@/lib/content";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: true },
};

/** Shown for unknown URLs and whenever a page calls notFound() (e.g. a deleted blog post). */
export default async function NotFound() {
  let posts: { slug: string; title: string; date: string }[] = [];
  try {
    posts = (await getPublishedPosts()).slice(0, 3).map((p) => ({
      slug: p.slug,
      title: p.title,
      date: new Date(p.publishedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    }));
  } catch {
    /* suggestions are optional */
  }
  return <NotFoundView posts={posts} />;
}
