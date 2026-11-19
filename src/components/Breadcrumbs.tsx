import Link from "next/link";
import { ChevronRight, House } from "lucide-react";
import { getSeo, ldJson } from "@/lib/seo";

export type Crumb = { label: string; href?: string };

/** Breadcrumb trail for inner pages (with schema.org BreadcrumbList for search engines). */
export default async function Breadcrumbs({ items }: { items: Crumb[] }) {
  const { siteUrl } = await getSeo();
  const all: Crumb[] = [{ label: "Home", href: "/" }, ...items];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: all.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      ...(c.href && { item: `${siteUrl}${c.href === "/" ? "" : c.href}` }),
    })),
  };

  return (
    <nav aria-label="Breadcrumb" className="animate-in fade-in slide-in-from-bottom-2 duration-700">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      <ol className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-line bg-ink-2/70 p-1 text-sm backdrop-blur">
        {all.map((c, i) => {
          const last = i === all.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 text-dim/60" />}
              {last || !c.href ? (
                <span
                  aria-current={last ? "page" : undefined}
                  className="flex min-w-0 items-center gap-1.5 rounded-md bg-volt/10 px-2.5 py-1 font-medium text-volt"
                >
                  {i === 0 && <House className="size-3.5" />}
                  <span className="max-w-[16rem] truncate sm:max-w-md">{c.label}</span>
                </span>
              ) : (
                <Link
                  href={c.href}
                  className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-dim transition hover:bg-ink-3 hover:text-paper"
                >
                  {i === 0 && <House className="size-3.5" />}
                  {c.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
