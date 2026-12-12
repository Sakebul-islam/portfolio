import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";

export function PageHead({
  title,
  intro,
  back,
  newHref,
  newLabel,
  children,
}: {
  title: string;
  /** One short line under the title, only when the page needs explaining. */
  intro?: React.ReactNode;
  back?: string;
  newHref?: string;
  newLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 items-center gap-3">
        {back && (
          <Link href={back} aria-label="Back" className="grid size-9 place-items-center rounded-lg border border-line text-dim hover:text-paper">
            <ArrowLeft className="size-4" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="text-xl leading-7 font-semibold tracking-tight">{title}</h1>
          {intro && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-dim">{intro}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {newHref && (
          <Link href={newHref} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-volt px-3.5 text-sm font-medium text-ink">
            <Plus className="size-4" /> {newLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

export function NoDb() {
  return (
    <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-5 text-sm leading-relaxed">
      <p className="font-medium text-amber-300">Database not connected</p>
      <p className="mt-1 text-dim">
        Add <code className="text-paper">DATABASE_URL</code> (from Neon) to <code>.env.local</code>, then run{" "}
        <code className="text-paper">npm run db:push</code> and <code className="text-paper">npm run db:seed</code>, and restart the dev server.
      </p>
    </div>
  );
}

/** A row of links that switch one thing on the page (a date range, a filter). */
export function Segments({ label, items }: { label: string; items: { href: string; label: React.ReactNode; on: boolean }[] }) {
  return (
    <nav aria-label={label} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg border border-line p-0.5 text-sm">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.on ? "page" : undefined}
          className={`rounded-md px-2.5 py-1 whitespace-nowrap transition-colors ${i.on ? "bg-ink-3 text-paper" : "text-dim hover:text-paper"}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
