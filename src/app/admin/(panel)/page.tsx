import { connection } from "next/server";
import Link from "next/link";
import { count, desc, eq } from "drizzle-orm";
import { CheckCircle2, CircleDashed, NotebookPen, FolderKanban, BriefcaseBusiness, ShieldCheck, ShieldAlert } from "lucide-react";
import { db, schema } from "@/db";
import { PageHead } from "@/components/admin/PageHead";
import { getSettings } from "@/lib/settings";


// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function Dashboard() {
  await connection(); // admin is always live data (request-time)
  let stats = { posts: 0, drafts: 0, projects: 0, jobs: 0 };
  let recent: { id: string; title: string; published: boolean; updatedAt: Date }[] = [];
  let dbError = "";
  let activity: { id: string; at: Date; event: string; ok: boolean; ip: string; userAgent: string }[] = [];
  if (db) {
    try {
      const [[p], [d], [pr], [j], r] = await Promise.all([
        db.select({ n: count() }).from(schema.posts),
        db.select({ n: count() }).from(schema.posts).where(eq(schema.posts.published, false)),
        db.select({ n: count() }).from(schema.projects),
        db.select({ n: count() }).from(schema.jobs),
        db
          .select({ id: schema.posts.id, title: schema.posts.title, published: schema.posts.published, updatedAt: schema.posts.updatedAt })
          .from(schema.posts)
          .orderBy(desc(schema.posts.updatedAt))
          .limit(5),
      ]);
      stats = { posts: p.n, drafts: d.n, projects: pr.n, jobs: j.n };
      recent = r;
      activity = await db
        .select({
          id: schema.auditLog.id,
          at: schema.auditLog.at,
          event: schema.auditLog.event,
          ok: schema.auditLog.ok,
          ip: schema.auditLog.ip,
          userAgent: schema.auditLog.userAgent,
        })
        .from(schema.auditLog)
        .orderBy(desc(schema.auditLog.at))
        .limit(8)
        .catch(() => []);
    } catch (err) {
      dbError = (err as Error).message;
    }
  }

  const cfg = await getSettings(["ai.geminiKey", "email.gmailUser", "email.gmailAppPassword", "media.cloudName", "media.apiKey", "media.apiSecret"]);
  const checks = [
    { label: "Database (Neon)", ok: Boolean(db) && !dbError, hint: dbError ? "Connected but tables missing — run npm run db:push" : "DATABASE_URL" },
    { label: "Image uploads (Cloudinary)", ok: Boolean(cfg["media.cloudName"] && cfg["media.apiKey"] && cfg["media.apiSecret"]), hint: "Settings → Image uploads" },
    { label: "AI assistant (Gemini)", ok: Boolean(cfg["ai.geminiKey"]), hint: "Settings → AI assistant" },
    { label: "Contact form (Gmail)", ok: Boolean(cfg["email.gmailUser"] && cfg["email.gmailAppPassword"]), hint: "Settings → Contact form email" },
  ];

  const cards = [
    { href: "/admin/posts", label: "Blog posts", value: stats.posts, sub: `${stats.drafts} draft${stats.drafts === 1 ? "" : "s"}`, icon: NotebookPen },
    { href: "/admin/projects", label: "Projects", value: stats.projects, sub: "on the Work section", icon: FolderKanban },
    { href: "/admin/experience", label: "Experience", value: stats.jobs, sub: "roles", icon: BriefcaseBusiness },
  ];

  return (
    <>
      <PageHead title="Dashboard" newHref="/admin/posts/new" newLabel="New post" />

      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map(({ href, label, value, sub, icon: Icon }) => (
          <Link key={href} href={href} className="group rounded-xl border border-line bg-ink-2 p-5 transition hover:border-volt/40">
            <div className="flex items-center justify-between text-dim">
              <span className="text-sm">{label}</span>
              <Icon className="size-4 transition group-hover:text-volt" />
            </div>
            <p className="mt-4 text-4xl font-medium tracking-tight">{value}</p>
            <p className="mt-1 text-xs text-dim">{sub}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-ink-2 p-5">
          <h2 className="mb-4 text-sm font-medium">Recently edited posts</h2>
          {recent.length ? (
            <ul className="divide-y divide-line">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/posts/${r.id}`} className="flex items-center justify-between gap-4 py-3 text-sm hover:text-volt">
                    <span className="truncate">{r.title}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${r.published ? "bg-volt/15 text-volt" : "bg-ink-3 text-dim"}`}>
                      {r.published ? "Published" : "Draft"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-dim">No posts yet.</p>
          )}
        </section>

        <section className="rounded-xl border border-line bg-ink-2 p-5 lg:col-span-2">
          <h2 className="mb-1 text-sm font-medium">Recent sign-in activity</h2>
          <p className="mb-4 text-xs text-dim">5 wrong passwords from one IP locks login for 15 minutes. Don&apos;t recognise an entry? Change ADMIN_SECRET to sign out everywhere.</p>
          {activity.length ? (
            <ul className="divide-y divide-line text-sm">
              {activity.map((a) => {
                const label = { login_ok: "Signed in", login_fail: "Wrong password", login_locked: "Blocked (rate limit)", logout: "Signed out" }[a.event] ?? a.event;
                const browser = /Edg\//.test(a.userAgent) ? "Edge" : /Chrome\//.test(a.userAgent) ? "Chrome" : /Firefox\//.test(a.userAgent) ? "Firefox" : /Safari\//.test(a.userAgent) ? "Safari" : "Other";
                const os = /Windows/.test(a.userAgent) ? "Windows" : /Android/.test(a.userAgent) ? "Android" : /iPhone|iPad/.test(a.userAgent) ? "iOS" : /Mac OS/.test(a.userAgent) ? "macOS" : /Linux/.test(a.userAgent) ? "Linux" : "";
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                    {a.ok ? <ShieldCheck className="size-4 text-volt" /> : <ShieldAlert className="size-4 text-amber-300" />}
                    <span className="min-w-36 font-medium">{label}</span>
                    <span className="font-mono text-xs text-dim">{a.ip}</span>
                    <span className="text-xs text-dim">{[browser, os].filter(Boolean).join(" · ")}</span>
                    <span className="ml-auto text-xs text-dim">
                      {a.at.toLocaleString("en-US", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-dim">No sign-in activity recorded yet.</p>
          )}
        </section>

        <section className="rounded-xl border border-line bg-ink-2 p-5">
          <h2 className="mb-4 text-sm font-medium">Setup checklist</h2>
          <ul className="space-y-3">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-3 text-sm">
                {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-volt" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-amber-300" />}
                <span>
                  {c.label}
                  {!c.ok && <span className="block font-mono text-xs text-dim">Set it in {c.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
