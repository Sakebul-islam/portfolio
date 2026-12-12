import { connection } from "next/server";
import Link from "next/link";
import { asc, desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";

import { requireAdmin } from "@/lib/auth";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (iso: string | null) => {
  if (!iso) return "Present";
  const [y, m] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function ExperienceAdmin() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Experience" /><NoDb /></>);
  const rows = await db.select().from(schema.jobs).orderBy(asc(schema.jobs.sortOrder), desc(schema.jobs.start));

  return (
    <>
      <PageHead title="Experience" newHref="/admin/experience/new" newLabel="Add role" />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center text-dim">
          No roles in the database yet. The site shows the built-in one. Run <code className="text-paper">npm run db:seed</code>, or{" "}
          <Link href="/admin/experience/new" className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper">add a role</Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/experience/${r.id}`} className="flex items-center gap-4 rounded-xl border border-line bg-ink-2 p-4 transition hover:border-paper/30">
                <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-paper font-mono text-sm font-bold text-ink">{r.monogram}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{r.title}</span>
                  <span className="block truncate text-sm text-dim">
                    {r.company} · {r.type} · {r.mode}
                  </span>
                </span>
                <span className="hidden shrink-0 text-sm text-dim sm:block">
                  {fmt(r.start)} – {fmt(r.end)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
