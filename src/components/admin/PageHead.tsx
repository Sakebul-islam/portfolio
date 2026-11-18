import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";

export function PageHead({
  title,
  back,
  newHref,
  newLabel,
  children,
}: {
  title: string;
  back?: string;
  newHref?: string;
  newLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        {back && (
          <Link href={back} aria-label="Back" className="grid size-9 place-items-center rounded-lg border border-line text-dim hover:text-paper">
            <ArrowLeft className="size-4" />
          </Link>
        )}
        <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
      </div>
      <div className="flex items-center gap-2">
        {children}
        {newHref && (
          <Link href={newHref} className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink">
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
