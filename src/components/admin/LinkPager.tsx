import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageList } from "@/lib/blog";

const cell = "grid h-8 min-w-8 place-items-center rounded-md px-2 text-sm tabular-nums transition-colors";

/** The same control as Pager, for lists that are cut on the server: every page is a link. */
export function LinkPager({
  page,
  pages,
  from,
  size,
  total,
  href,
  label = "Pages",
  className = "",
}: {
  page: number;
  pages: number;
  from: number;
  size: number;
  total: number;
  href: (page: number) => string;
  label?: string;
  className?: string;
}) {
  if (pages <= 1) return null;
  const step = (to: number, name: string, Icon: typeof ChevronLeft) =>
    to >= 1 && to <= pages ? (
      <Link href={href(to)} scroll={false} aria-label={name} className={`${cell} text-dim hover:text-paper`}>
        <Icon className="size-4" />
      </Link>
    ) : (
      <span aria-hidden className={`${cell} text-dim opacity-35`}>
        <Icon className="size-4" />
      </span>
    );
  return (
    <nav aria-label={label} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${className}`}>
      <p className="text-xs text-dim tabular-nums">
        {from + 1}–{Math.min(from + size, total)} of {total.toLocaleString("en-US")}
      </p>
      <div className="flex items-center gap-0.5">
        {step(page - 1, "Previous page", ChevronLeft)}
        {pageList(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} aria-hidden className="px-1 text-sm text-dim">
              …
            </span>
          ) : (
            <Link
              key={n}
              href={href(n)}
              scroll={false}
              aria-label={`Page ${n}`}
              aria-current={n === page ? "page" : undefined}
              className={`${cell} ${n === page ? "bg-ink-3 text-paper" : "text-dim hover:text-paper"}`}
            >
              {n}
            </Link>
          ),
        )}
        {step(page + 1, "Next page", ChevronRight)}
      </div>
    </nav>
  );
}
