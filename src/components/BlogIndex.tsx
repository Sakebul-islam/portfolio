"use client";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { Post } from "@/lib/content";
import PostCard from "./PostCard";

/** Client-side tag filter + search over the (already cached) list of published posts. */
export default function BlogIndex({ posts }: { posts: Post[] }) {
  const [tag, setTag] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const tags = useMemo(() => [...new Set(posts.flatMap((p) => p.tags))].sort(), [posts]);

  const filtered = posts.filter(
    (p) =>
      (!tag || p.tags.includes(tag)) &&
      (!q.trim() || `${p.title} ${p.excerpt} ${p.tags.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const [first, ...rest] = filtered;
  const filtering = Boolean(tag || q.trim());

  return (
    <>
      <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {[null, ...tags].map((t) => (
            <button
              key={t ?? "all"}
              onClick={() => setTag(t)}
              className={`rounded-full border px-3.5 py-1.5 text-sm transition ${
                tag === t ? "border-volt bg-volt text-ink" : "border-line text-dim hover:border-paper/30 hover:text-paper"
              }`}
            >
              {t ?? "All"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 rounded-full border border-line bg-ink-2 px-4 focus-within:border-volt/60 md:w-72">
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
                {(filtering ? filtered : rest).map((p) => (
                  <PostCard key={p.slug} post={p} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
