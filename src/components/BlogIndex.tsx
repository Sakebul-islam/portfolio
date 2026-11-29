"use client";
import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import type { PostSummary } from "@/lib/content";
import PostCard from "./PostCard";

/** Client-side tag filter + search over the (already cached) list of published posts. */
export default function BlogIndex({ posts }: { posts: PostSummary[] }) {
  const [tag, setTag] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  // Newest posts first; the rest load on demand (the list grows by one post a day).
  const PAGE = 9;
  const [limit, setLimit] = useState(PAGE);

  // Tags ranked by how many posts use them; only the most-used ones show by default.
  const ranked = useMemo(() => {
    const count = new Map<string, number>();
    for (const p of posts) for (const t of p.tags) count.set(t, (count.get(t) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => ({ name, n }));
  }, [posts]);
  const TOP = 8;
  const top = ranked.slice(0, TOP);
  const more = ranked.slice(TOP).sort((a, b) => a.name.localeCompare(b.name));
  // A tag picked from "More" stays visible in the main row.
  const pickedExtra = tag && !top.some((t) => t.name === tag) ? ranked.find((t) => t.name === tag) : undefined;
  const visible = pickedExtra ? [...top, pickedExtra] : top;

  const pill = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm whitespace-nowrap transition ${
      active ? "border-volt bg-volt text-ink" : "border-line text-dim hover:border-paper/30 hover:text-paper"
    }`;
  const countCls = (active: boolean) => `font-mono text-[11px] ${active ? "text-ink/60" : "text-dim/60"}`;

  const filtered = posts.filter(
    (p) =>
      (!tag || p.tags.includes(tag)) &&
      (!q.trim() || `${p.title} ${p.excerpt} ${p.tags.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const [first, ...rest] = filtered;
  const filtering = Boolean(tag || q.trim());
  const list = filtering ? filtered : rest;
  const shown = list.slice(0, limit);

  return (
    <>
      <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 flex-1">
          {/* One tidy row: scrolls sideways on phones, wraps on larger screens. */}
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            <button onClick={() => setTag(null)} className={pill(tag === null)} aria-pressed={tag === null}>
              All <span className={countCls(tag === null)}>{posts.length}</span>
            </button>
            {visible.map((t) => (
              <button key={t.name} onClick={() => setTag(tag === t.name ? null : t.name)} className={pill(tag === t.name)} aria-pressed={tag === t.name}>
                {t.name} <span className={countCls(tag === t.name)}>{t.n}</span>
              </button>
            ))}
            {more.length > 0 && (
              <button
                onClick={() => setShowAll((v) => !v)}
                aria-expanded={showAll}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line px-3.5 py-1.5 text-sm whitespace-nowrap text-dim transition hover:border-volt/50 hover:text-volt"
              >
                {showAll ? "Fewer topics" : `+${more.length} more`}
                <ChevronDown className={`size-3.5 transition-transform duration-300 ${showAll ? "rotate-180" : ""}`} />
              </button>
            )}
          </div>

          {/* All remaining topics, A–Z, revealed smoothly. */}
          <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${showAll ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
            <div className="overflow-hidden">
              <div className="mt-3 flex flex-wrap gap-1.5 rounded-xl border border-line bg-ink-2/60 p-3">
                {more.map((t) => (
                  <button
                    key={t.name}
                    tabIndex={showAll ? 0 : -1}
                    onClick={() => setTag(tag === t.name ? null : t.name)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[13px] transition ${
                      tag === t.name ? "bg-volt text-ink" : "text-dim hover:bg-ink-3 hover:text-paper"
                    }`}
                  >
                    {t.name} <span className={countCls(tag === t.name)}>{t.n}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <label className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-ink-2 px-4 focus-within:border-volt/60 md:w-72">
          <Search className="size-4 text-dim" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search articles…"
            aria-label="Search articles"
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-dim"
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-12 text-center text-dim">No articles match that yet.</p>
      ) : (
        <div className="space-y-12">
          {!filtering && first && <PostCard post={first} featured />}
          {(filtering ? filtered : rest).length > 0 && (
            <div>
              {!filtering && (
                <div className="mb-6 flex items-center gap-4">
                  <p className="label shrink-0">More articles</p>
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {shown.map((p) => (
                  <PostCard key={p.slug} post={p} />
                ))}
              </div>
              {list.length > shown.length && (
                <div className="mt-10 flex justify-center">
                  <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="btn btn-ghost h-11 rounded-full px-6 text-sm">
                    Show more articles <span className="font-mono text-xs text-dim">{list.length - shown.length} left</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
