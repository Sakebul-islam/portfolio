import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { PostSummary } from "@/lib/content";
import PostCard from "./PostCard";
import { Reveal, SectionHead } from "./Reveal";

/** Homepage section: the 3 newest articles. Hidden until there's at least one post. */
export default function LatestPosts({ posts }: { posts: PostSummary[] }) {
  if (posts.length === 0) return null;
  return (
    <section id="blog" className="mx-auto max-w-[1400px] px-5 py-8 md:py-10 sm:px-8">
      <SectionHead
        index="05"
        label="Writing"
        title={[
          <span key="1">Latest from</span>,
          <span key="2">
            the <span className="serif">blog.</span>
          </span>,
        ]}
        aside={
          <Link href="/blog" className="btn btn-ghost h-10 rounded-full px-4 text-sm text-dim hover:text-paper">
            All articles <ArrowUpRight className="size-4" />
          </Link>
        }
      />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((p, i) => (
          <Reveal key={p.slug} delay={i * 0.06}>
            <PostCard post={p} />
          </Reveal>
        ))}
      </div>
    </section>
  );
}
