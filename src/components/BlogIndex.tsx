"use client";
import { useState } from "react";
import Link from "next/link";
import Form from "next/form";
import { ChevronDown, Search, X } from "lucide-react";
import type { BlogTag, PostsPage } from "@/lib/content";
import { BLOG_QUERY_MAX } from "@/lib/blog";
import PostCard from "./PostCard";
import BlogPagination, { blogHref } from "./BlogPagination";

/**
 * The /blog list. Everything lives in the URL (?tag=…&q=…&page=…) and the server returns one page at a time,
 * so links are shareable, the back button works, and it all works without JavaScript too (plain links + a GET form).
 */
export default function BlogIndex({
  tags,
  tag,
  q,
  data,
  allTotal,
  notice,
}: {
  allTotal: number;
  tags: BlogTag[];
  tag: string | null;
  q: string;
  data: PostsPage;
  notice?: string;
}) {
  const [showAll, setShowAll] = useState(false);

  // Tags ranked by use; only the most-used show by default, the rest A–Z behind "+N more".
  const TOP = 8;
  const top = tags.slice(0, TOP);
  const more = tags.slice(TOP).sort((a, b) => a.name.localeCompare(b.name));
  const pickedExtra = tag && !top.some((t) => t.name === tag) ? tags.find((t) => t.name === tag) : undefined;
  const visible = pickedExtra ? [...top, pickedExtra] : top;

  const pill = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm whitespace-nowrap transition ${
      active ? "border-volt bg-volt text-ink" : "border-line text-dim hover:border-paper/30 hover:text-paper"
    }`;
  const countCls = (active: boolean) => `font-mono text-[11px] ${active ? "text-ink/60" : "text-dim/60"}`;
  // Picking a tag keeps the search text and starts again at page 1; picking the active tag clears it.
  const tagHref = (t: string | null) => blogHref({ tag: t, q, page: 1 });

  const filtering = Boolean(tag || q);
  const empty = !data.featured && data.items.length === 0;

  return (
    <>
      <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 flex-1">
          <nav aria-label="Filter by topic" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            <Link href={tagHref(null)} scroll={false} className={pill(tag === null)} aria-current={tag === null ? "page" : undefined}>
              All <span className={countCls(tag === null)}>{allTotal}</span>
            </Link>
            {visible.map((t) => (
              <Link
                key={t.name}
                href={tagHref(tag === t.name ? null : t.name)}
                scroll={false}
                className={pill(tag === t.name)}
                aria-current={tag === t.name ? "page" : undefined}
              >
                {t.name} <span className={countCls(tag === t.name)}>{t.n}</span>
              </Link>
            ))}
            {more.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                aria-expanded={showAll}
                aria-controls="blog-more-topics"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line px-3.5 py-1.5 text-sm whitespace-nowrap text-dim transition hover:border-volt/50 hover:text-volt"
              >
                {showAll ? "Fewer topics" : `+${more.length} more`}
                <ChevronDown className={`size-3.5 transition-transform duration-300 ${showAll ? "rotate-180" : ""}`} />
              </button>
            )}
          </nav>

          {/* All remaining topics, A–Z, revealed smoothly. */}
          <div
            id="blog-more-topics"
            className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${showAll ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
          >
            <div className="overflow-hidden" inert={!showAll}>
              <div className="mt-3 flex flex-wrap gap-1.5 rounded-xl border border-line bg-ink-2/60 p-3">
                {more.map((t) => (
                  <Link
                    key={t.name}
                    href={tagHref(tag === t.name ? null : t.name)}
                    scroll={false}
                    aria-current={tag === t.name ? "page" : undefined}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[13px] transition ${
                      tag === t.name ? "bg-volt text-ink" : "text-dim hover:bg-ink-3 hover:text-paper"
                    }`}
                  >
                    {t.name} <span className={countCls(tag === t.name)}>{t.n}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* A plain GET form: works without JavaScript; with it, next/form navigates client-side. */}
        <Form action="/blog" scroll={false} role="search" className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-ink-2 px-4 focus-within:border-volt/60 md:w-72">
          <Search aria-hidden className="size-4 shrink-0 text-dim" />
          {tag && <input type="hidden" name="tag" value={tag} />}
          <input
            key={q}
            type="search"
            name="q"
            defaultValue={q}
            maxLength={BLOG_QUERY_MAX}
            placeholder="Search articles…"
            aria-label="Search articles"
            enterKeyHint="search"
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-dim [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <Link href={blogHref({ tag, q: "", page: 1 })} scroll={false} aria-label="Clear search" className="text-dim transition hover:text-paper">
              <X className="size-4" />
            </Link>
          )}
        </Form>
      </div>

      <div id="articles" className="scroll-mt-28">
        {/* Always in the DOM, so screen readers announce the very first filter change too. */}
        <p className={filtering && !notice ? "mb-6 text-sm text-dim" : "sr-only"} aria-live="polite">
          {filtering && !notice && (
            <>
              {data.total} article{data.total === 1 ? "" : "s"}
              {tag && (
                <>
                  {" "}in <span className="text-paper">{tag}</span>
                </>
              )}
              {q && (
                <>
                  {" "}matching <span className="text-paper">“{q}”</span>
                </>
              )}
            </>
          )}
        </p>

        {notice ? (
          <p className="rounded-2xl border border-dashed border-line p-12 text-center text-dim" role="status">
            {notice}
          </p>
        ) : empty ? (
          <p className="rounded-2xl border border-dashed border-line p-12 text-center text-dim">No articles match that yet.</p>
        ) : (
          <div className="space-y-12">
            {data.featured && <PostCard post={data.featured} featured />}
            {data.items.length > 0 && (
              <div>
                {data.featured && (
                  <div className="mb-6 flex items-center gap-4">
                    <p className="label shrink-0">More articles</p>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                )}
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {data.items.map((p) => (
                    <PostCard key={p.slug} post={p} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {!notice && <BlogPagination page={data.page} pages={data.pages} tag={tag} q={q} />}
      </div>
    </>
  );
}
