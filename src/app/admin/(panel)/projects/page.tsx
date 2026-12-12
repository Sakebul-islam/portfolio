import { connection } from "next/server";
import { cookies } from "next/headers";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import ViewToggle, { type ListView } from "@/components/admin/ViewToggle";
import ProjectQuickActions from "@/components/admin/ProjectQuickActions";
import { FEATURED_MAX } from "@/lib/content";
import { requireAdmin } from "@/lib/auth";

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

const VIEW_COOKIE = "admin_projects_view"; // set by setProjectsView()

function Badges({ visible, sortOrder, featured }: { visible: boolean; sortOrder: number; featured: boolean }) {
  return (
    <>
      <span className={`rounded-md px-1.5 py-0.5 text-xs ${visible ? "bg-ink-3 text-paper" : "bg-ink-3 text-dim"}`}>
        {visible ? `#${sortOrder}` : "Hidden"}
      </span>
      {featured && <span className="rounded-md bg-paper px-1.5 py-0.5 text-xs text-ink">★ Pinned</span>}
    </>
  );
}

export default async function ProjectsAdmin() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Projects" /><NoDb /></>);
  const [rows, jar] = await Promise.all([
    db.select().from(schema.projects).orderBy(asc(schema.projects.sortOrder), asc(schema.projects.id)),
    cookies(),
  ]);
  const view: ListView = jar.get(VIEW_COOKIE)?.value === "list" ? "list" : "grid";
  const featured = rows.filter((r) => r.featured).length;

  return (
    <>
      <PageHead title="Projects" newHref="/admin/projects/new" newLabel="New project" />
      {rows.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-dim">
            <span className="text-paper">
              {featured} / {FEATURED_MAX}
            </span>{" "}
            pinned to the home page{featured < FEATURED_MAX && ` (the other ${FEATURED_MAX - featured} home slot${FEATURED_MAX - featured === 1 ? "" : "s"} show your best sellers)`} · all{" "}
            {rows.filter((r) => r.visible).length} visible projects are on{" "}
            <Link href="/work" target="_blank" className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper">/work</Link>.
          </p>
          <ViewToggle value={view} />
        </div>
      )}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center text-dim">
          No projects in the database yet. The site shows the built-in ones. Run <code className="text-paper">npm run db:seed</code> to import them, or{" "}
          <Link href="/admin/projects/new" className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper">add one</Link>
        </div>
      ) : view === "list" ? (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-ink-2">
          {rows.map((r) => (
            <li key={r.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 transition hover:bg-ink-3 ${r.visible ? "" : "opacity-70"}`}>
              <Link href={`/admin/projects/${r.id}`} className="group flex min-w-0 flex-1 basis-64 items-center gap-4">
                <span className="block h-10 w-16 shrink-0 overflow-hidden rounded-md bg-ink">
                  {r.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.imageUrl} alt="" loading="lazy" className="size-full object-contain p-0.5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium group-hover:text-paper">{r.title}</span>
                  <span className="block truncate text-xs text-dim">{r.tag}</span>
                </span>
                <span className="hidden truncate text-xs text-dim lg:block lg:max-w-48">{r.role}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <Badges visible={r.visible} sortOrder={r.sortOrder} featured={r.featured} />
                </span>
              </Link>
              <ProjectQuickActions id={r.id} title={r.title} visible={r.visible} featured={r.featured} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <div key={r.id} className={`group overflow-hidden rounded-xl border border-line bg-ink-2 transition hover:border-paper/30 ${r.visible ? "" : "opacity-70"}`}>
              <Link href={`/admin/projects/${r.id}`} className="block">
                <div className="aspect-[16/9] bg-ink">
                  {r.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.imageUrl} alt="" loading="lazy" className="size-full object-contain p-3" />
                  )}
                </div>
                <div className="flex items-start justify-between gap-3 p-4 pb-3">
                  <div>
                    <p className="font-medium group-hover:text-paper">{r.title}</p>
                    <p className="text-xs text-dim">{r.tag}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badges visible={r.visible} sortOrder={r.sortOrder} featured={r.featured} />
                  </div>
                </div>
              </Link>
              <div className="border-t border-line px-4 py-3">
                <ProjectQuickActions id={r.id} title={r.title} visible={r.visible} featured={r.featured} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
