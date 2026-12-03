import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { blogHref, pageList } from "@/lib/blog";

export { blogHref };

/** Numbered pagination for /blog: real links (crawlable, shareable, work without JavaScript). */
export default function BlogPagination({ page, pages, tag, q }: { page: number; pages: number; tag: string | null; q: string }) {
  if (pages <= 1) return null;
  const href = (p: number) => blogHref({ tag, q, page: p });
  const step = "inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-sm transition";
  const on = `${step} text-paper hover:border-volt/50 hover:text-volt`;
  const off = `${step} pointer-events-none text-dim/50`;

  return (
    <nav aria-label="Blog pages" className="mt-14 flex flex-wrap items-center justify-center gap-2">
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev" className={on}>
          <ArrowLeft aria-hidden className="size-4" /> Newer
        </Link>
      ) : (
        <span aria-disabled="true" className={off}>
          <ArrowLeft aria-hidden className="size-4" /> Newer
        </span>
      )}

      <ol className="flex items-center gap-1">
        {pageList(page, pages).map((n, i) =>
          n === null ? (
            <li key={`gap-${i}`} aria-hidden className="px-1 font-mono text-sm text-dim">
              …
            </li>
          ) : (
            <li key={n}>
              <Link
                href={href(n)}
                aria-label={`Page ${n}`}
                aria-current={n === page ? "page" : undefined}
                className={`grid size-10 place-items-center rounded-full font-mono text-sm transition ${
                  n === page ? "bg-volt text-ink" : "border border-line text-dim hover:border-volt/50 hover:text-paper"
                }`}
              >
                {n}
              </Link>
            </li>
          ),
        )}
      </ol>

      {page < pages ? (
        <Link href={href(page + 1)} rel="next" className={on}>
          Older <ArrowRight aria-hidden className="size-4" />
        </Link>
      ) : (
        <span aria-disabled="true" className={off}>
          Older <ArrowRight aria-hidden className="size-4" />
        </span>
      )}

      <p className="sr-only" aria-live="polite">
        Page {page} of {pages}
      </p>
    </nav>
  );
}
