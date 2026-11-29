import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Clock } from "lucide-react";
import { canOptimize } from "@/lib/images";
import type { PostSummary } from "@/lib/content";
import AuthorAvatar from "./AuthorAvatar";
import { LogoMark } from "./Logo";

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Dhaka" });

/** Designed cover for posts without an image: mesh gradient, grid texture, title in serif. */
function CoverFallback({ title, tag }: { title: string; tag?: string }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0e0f0a]">
      <div className="absolute -top-1/3 -left-1/4 size-[80%] rounded-full bg-volt/25 blur-3xl" />
      <div className="absolute -right-1/4 -bottom-1/3 size-[70%] rounded-full bg-iris/25 blur-3xl" />
      <div
        className="absolute inset-0 opacity-[0.15]"
        style={{
          backgroundImage: "linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />
      <div className="relative flex h-full flex-col justify-between p-6">
        <div className="flex items-center justify-between">
          <LogoMark className="size-7" />
          {tag && <span className="rounded-full border border-white/15 bg-black/30 px-2.5 py-0.5 text-[0.65rem] text-paper/80 backdrop-blur">{tag}</span>}
        </div>
        <p className="serif line-clamp-3 text-[clamp(1.4rem,2.6vw,2rem)] leading-[1.1] text-paper">{title}</p>
      </div>
    </div>
  );
}

function Cover({ post, sizes, className = "", priority = false }: { post: PostSummary; sizes: string; className?: string; priority?: boolean }) {
  return (
    <div className={`relative overflow-hidden bg-ink-3 ${className}`}>
      {post.coverUrl ? (
        <Image
          src={post.coverUrl}
          unoptimized={!canOptimize(post.coverUrl)}
          alt={post.title}
          fill
          sizes={sizes}
          // The featured card's cover is the blog page's largest element (LCP) — load it first.
          preload={priority}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className="object-cover transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04]"
        />
      ) : (
        <CoverFallback title={post.title} tag={post.tags[0]} />
      )}
    </div>
  );
}

function Meta({ post }: { post: PostSummary }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[0.7rem] tracking-wider text-dim uppercase">
      <time dateTime={post.publishedAt}>{fmtDate(post.publishedAt)}</time>
      <span className="size-1 rounded-full bg-dim/50" />
      <span className="inline-flex items-center gap-1">
        <Clock className="size-3" /> {post.readingMinutes} min read
      </span>
    </div>
  );
}

function Tags({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.slice(0, 3).map((t) => (
        <span key={t} className="rounded-full border border-volt/25 bg-volt/[0.07] px-2.5 py-0.5 text-xs text-volt/90">
          {t}
        </span>
      ))}
    </div>
  );
}

function Author() {
  return (
    <span className="flex items-center gap-2.5">
      <AuthorAvatar className="size-8" />
      <span className="text-sm text-paper/90">Sakebul Islam</span>
    </span>
  );
}

const card =
  "group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-ink-2 transition duration-500 hover:-translate-y-1 hover:border-volt/40 hover:shadow-[0_30px_60px_-30px_rgba(212,255,63,.25)]";

export default function PostCard({ post, featured = false }: { post: PostSummary; featured?: boolean }) {
  if (featured) {
    return (
      <Link href={`/blog/${post.slug}`} className={`${card} lg:grid lg:grid-cols-[1.2fr_1fr]`}>
        <Cover post={post} priority sizes="(min-width:1024px) 55vw, 100vw" className="aspect-[16/10] lg:aspect-auto lg:min-h-[26rem]" />
        <div className="flex flex-col gap-5 p-7 sm:p-10 lg:justify-center">
          <span className="w-fit rounded-full bg-volt px-3 py-1 font-mono text-[0.65rem] font-semibold tracking-widest text-ink uppercase">Latest</span>
          <Meta post={post} />
          <h2 className="text-3xl leading-[1.08] font-medium tracking-[-0.025em] text-balance transition-colors group-hover:text-volt sm:text-4xl">
            {post.title}
          </h2>
          {post.excerpt && <p className="line-clamp-3 text-lg leading-relaxed text-dim text-pretty">{post.excerpt}</p>}
          <Tags tags={post.tags} />
          <div className="mt-2 flex items-center justify-between gap-4 border-t border-line pt-5">
            <Author />
            <span className="inline-flex items-center gap-2 text-sm font-medium text-volt">
              Read article <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link href={`/blog/${post.slug}`} className={card}>
      <Cover post={post} sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" className="aspect-[16/10]" />
      <div className="flex flex-1 flex-col gap-3 p-6">
        <Meta post={post} />
        <h3 className="line-clamp-2 text-xl leading-snug font-medium tracking-tight text-balance transition-colors group-hover:text-volt">
          {post.title}
        </h3>
        {post.excerpt && <p className="line-clamp-2 text-sm leading-relaxed text-dim">{post.excerpt}</p>}
        <div className="mt-auto pt-2">
          <Tags tags={post.tags} />
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <Author />
          <ArrowUpRight className="size-5 text-dim transition group-hover:rotate-45 group-hover:text-volt" />
        </div>
      </div>
    </Link>
  );
}
