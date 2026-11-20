import { connection } from "next/server";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function ProjectsAdmin() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Projects" /><NoDb /></>);
  const rows = await db.select().from(schema.projects).orderBy(asc(schema.projects.sortOrder), asc(schema.projects.id));

  return (
    <>
      <PageHead title="Projects" newHref="/admin/projects/new" newLabel="New project" />
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center text-dim">
          No projects in the database yet — the site shows the built-in ones. Run <code className="text-paper">npm run db:seed</code> to import them, or{" "}
          <Link href="/admin/projects/new" className="text-volt">add one →</Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <Link key={r.id} href={`/admin/projects/${r.id}`} className="group overflow-hidden rounded-xl border border-line bg-ink-2 transition hover:border-volt/40">
              <div className="aspect-[16/9] bg-ink">
                {r.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.imageUrl} alt="" className="size-full object-contain p-3" />
                )}
              </div>
              <div className="flex items-start justify-between gap-3 p-4">
                <div>
                  <p className="font-medium group-hover:text-volt">{r.title}</p>
                  <p className="text-xs text-dim">{r.tag}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${r.visible ? "bg-volt/15 text-volt" : "bg-ink-3 text-dim"}`}>
                  {r.visible ? `#${r.sortOrder}` : "Hidden"}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
