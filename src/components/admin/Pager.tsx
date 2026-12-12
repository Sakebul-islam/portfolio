"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageList } from "@/lib/blog";

/**
 * Splits a list into pages. `key` is whatever the list is filtered by: when it changes the list goes back to
 * page 1. If rows are deleted and the page no longer exists, the last one is shown.
 */
export function usePaged<T>(rows: T[], size: number, key = "") {
  const [state, setState] = useState({ key, page: 1 });
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(state.key === key ? state.page : 1, pages);
  const from = (page - 1) * size;
  return {
    rows: rows.slice(from, from + size),
    pager: { page, pages, from, size, total: rows.length, /** Pass the new key too when the filter changes at the same moment. */
      onPage: (p: number, k = key) => setState({ key: k, page: p }),
    },
  };
}

const cell = "grid h-8 min-w-8 place-items-center rounded-md px-2 text-sm tabular-nums transition-colors";

/** "21-40 of 132" with page numbers. Nothing is shown when everything fits on one page. */
export default function Pager({
  page,
  pages,
  from,
  size,
  total,
  onPage,
  label = "Pages",
  className = "",
}: {
  page: number;
  pages: number;
  from: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
  label?: string;
  className?: string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${className}`}>
      <p aria-live="polite" className="text-xs text-dim tabular-nums">
        {from + 1}–{Math.min(from + size, total)} of {total.toLocaleString("en-US")}
      </p>
      <div className="flex items-center gap-0.5">
        <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => onPage(page - 1)} className={`${cell} text-dim hover:text-paper disabled:opacity-35`}>
          <ChevronLeft className="size-4" />
        </button>
        {pageList(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} aria-hidden className="px-1 text-sm text-dim">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              aria-label={`Page ${n}`}
              aria-current={n === page ? "page" : undefined}
              onClick={() => onPage(n)}
              className={`${cell} ${n === page ? "bg-ink-3 text-paper" : "text-dim hover:text-paper"}`}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" aria-label="Next page" disabled={page === pages} onClick={() => onPage(page + 1)} className={`${cell} text-dim hover:text-paper disabled:opacity-35`}>
          <ChevronRight className="size-4" />
        </button>
      </div>
    </nav>
  );
}
