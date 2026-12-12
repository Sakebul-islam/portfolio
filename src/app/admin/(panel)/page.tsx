import { connection } from "next/server";
import Link from "next/link";
import { and, asc, count, desc, eq, gt, isNotNull, lte, notInArray } from "drizzle-orm";
import { ChevronRight } from "lucide-react";
import { db, schema } from "@/db";
import { PageHead } from "@/components/admin/PageHead";
import DailyChart from "@/components/admin/analytics/DailyChart";
import { getSettings } from "@/lib/settings";
import { getAnalytics } from "@/lib/features/analytics";
import { getInsights } from "@/lib/features/ai-insights";
import { getSecurityOverview, getUptimeOverview, uptimeText } from "@/lib/features/monitor";
import { backupStatus } from "@/lib/features/backups";
import { formatBytes, getDbUsage } from "@/lib/features/db-usage";
import { getNewsletterHistory } from "@/lib/features/newsletter";
import { getConfig } from "@/lib/autoblog/config";
import { recentRuns, upcomingRun } from "@/lib/autoblog/pipeline";
import { summarize } from "@/lib/seo-audit";
import { getPostAudits } from "@/lib/seo-audit-cache";
import { queryLabel } from "@/lib/query-types";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

const TZ = "Asia/Dhaka";

/** Never let one feature's error break the whole dashboard. */
const safe = <T,>(p: Promise<T>, fallback: T): Promise<T> => p.catch((err) => (console.error("[dashboard]", err), fallback));

const EVENT_LABEL: Record<string, string> = {
  login_ok: "Signed in",
  login_fail: "Wrong password",
  login_locked: "Login blocked (rate limit)",
  logout: "Signed out",
  password_changed: "Password changed",
  password_change_fail: "Password change failed",
  backup_created: "Backup saved",
  backup_failed: "Backup failed",
  backup_restore: "Backup restored",
  autoblog_saved: "Auto-blog settings saved",
  autoblog_run: "Auto-blog run started",
  autoblog_toggled: "Auto-blog switched",
  settings_saved: "Settings saved",
  knowledge_saved: "AI knowledge updated",
};

const n = (v: number) => v.toLocaleString("en-US");
const fmtTime = (d: Date | string, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }) =>
  new Date(d).toLocaleString("en-GB", { timeZone: TZ, ...opts });
function ago(d: Date | string, now: number) {
  const m = Math.round((now - new Date(d).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

export default async function Dashboard() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  const nowDate = new Date(); // request time (after connection())
  const now = nowDate.getTime();

  const cfg = await getSettings(["ai.geminiKey", "email.gmailUser", "email.gmailAppPassword", "media.cloudName", "media.apiKey", "media.apiSecret"]);

  const [analytics, insights, uptime, security, backup, newsletterHistory, autoCfg, runs, counts, leads, subs, scheduled, seoAudits, activity, pendingTestimonials] =
    await Promise.all([
      safe(getAnalytics(30), null),
      safe(getInsights(7), null),
      safe(getUptimeOverview(), null),
      safe(getSecurityOverview(), null),
      safe(backupStatus(), null),
      safe(getNewsletterHistory(), []),
      safe(getConfig(), null),
      safe(recentRuns(1), []),
      db
        ? safe(
            Promise.all([
              db.select({ n: count() }).from(schema.posts).where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, nowDate))),
              db.select({ n: count() }).from(schema.posts).where(eq(schema.posts.published, false)),
              db.select({ n: count() }).from(schema.projects),
            ]).then(([[p], [d], [pr]]) => ({ posts: p.n, drafts: d.n, projects: pr.n })),
            { posts: 0, drafts: 0, projects: 0 },
          )
        : { posts: 0, drafts: 0, projects: 0 },
      db
        ? safe(
            Promise.all([
              db.select({ stage: schema.messages.stage, n: count() }).from(schema.messages).groupBy(schema.messages.stage),
              db
                .select({ n: count() })
                .from(schema.messages)
                .where(and(isNotNull(schema.messages.followUpAt), lte(schema.messages.followUpAt, nowDate), notInArray(schema.messages.stage, ["won", "lost"]))),
              db
                .select({ id: schema.messages.id, name: schema.messages.name, type: schema.messages.type, stage: schema.messages.stage, read: schema.messages.read, createdAt: schema.messages.createdAt })
                .from(schema.messages)
                .orderBy(desc(schema.messages.createdAt))
                .limit(5),
              db.select({ n: count() }).from(schema.messages).where(eq(schema.messages.read, false)),
            ]).then(([byStage, [due], recent, [unread]]) => ({
              byStage: Object.fromEntries(byStage.map((r) => [r.stage, r.n])) as Record<string, number>,
              due: due.n,
              recent,
              unread: unread.n,
            })),
            { byStage: {} as Record<string, number>, due: 0, recent: [], unread: 0 },
          )
        : { byStage: {} as Record<string, number>, due: 0, recent: [], unread: 0 },
      db
        ? safe(
            db
              .select({ status: schema.subscribers.status, n: count() })
              .from(schema.subscribers)
              .groupBy(schema.subscribers.status)
              .then((r) => Object.fromEntries(r.map((x) => [x.status, x.n])) as Record<string, number>),
            {} as Record<string, number>,
          )
        : ({} as Record<string, number>),
      db
        ? safe(
            db
              .select({ id: schema.posts.id, title: schema.posts.title, publishedAt: schema.posts.publishedAt })
              .from(schema.posts)
              .where(and(eq(schema.posts.published, true), gt(schema.posts.publishedAt, nowDate)))
              .orderBy(asc(schema.posts.publishedAt))
              .limit(3),
            [],
          )
        : [],
      // The SEO audit needs every post's Markdown — cached under the `posts` tag instead of re-read here.
      safe(getPostAudits(), []),
      db
        ? safe(
            db
              .select({ id: schema.auditLog.id, at: schema.auditLog.at, event: schema.auditLog.event, ok: schema.auditLog.ok })
              .from(schema.auditLog)
              .orderBy(desc(schema.auditLog.at))
              .limit(7),
            [],
          )
        : [],
      db ? safe(db.select({ n: count() }).from(schema.testimonials).where(eq(schema.testimonials.status, "pending")).then(([r]) => r.n), 0) : 0,
    ]);

  const seo = seoAudits.length ? summarize(seoAudits) : null;
  const dbUsage = await safe(getDbUsage(), null);
  const next = autoCfg?.enabled ? await safe(upcomingRun(autoCfg), null) : null;
  const lastRun = runs[0];
  const lastNewsletter = newsletterHistory[0];

  // Traffic numbers (last 30 days vs the 30 before)
  const days = (analytics?.days ?? []).slice(-30);
  const cur = analytics?.current ?? { views: 0, visitors: 0, ai: 0 };
  const prev = analytics?.previous ?? { views: 0, visitors: 0, ai: 0 };
  const openLeads = ["new", "talking", "proposal"].reduce((s, k) => s + (leads.byStage[k] ?? 0), 0);
  const won = leads.byStage.won ?? 0;
  const lost = leads.byStage.lost ?? 0;

  const missing = [
    !cfg["ai.geminiKey"] && "Gemini",
    !(cfg["email.gmailUser"] && cfg["email.gmailAppPassword"]) && "Gmail",
    !(cfg["media.cloudName"] && cfg["media.apiKey"] && cfg["media.apiSecret"]) && "Cloudinary",
  ].filter(Boolean);
  const unread = leads.unread;
  const unanswered = insights?.unanswered.length ?? 0;
  const s1 = (k: number, one: string, many = `${one}s`) => `${n(k)} ${k === 1 ? one : many}`;

  // Only things that need the owner to do something. An empty list is the normal, good state.
  const todo = [
    unread > 0 && { href: "/admin/messages", text: s1(unread, "unread message") },
    leads.due > 0 && { href: "/admin/leads", text: `${s1(leads.due, "follow-up")} due` },
    pendingTestimonials > 0 && { href: "/admin/testimonials", text: `${s1(pendingTestimonials, "testimonial")} to approve` },
    unanswered > 0 && { href: "/admin/ai-insights?range=7", text: `${s1(unanswered, "question")} the AI couldn't answer` },
    seo && seo.needsWork > 0 && { href: "/admin/seo", text: `${s1(seo.needsWork, "post")} with SEO problems` },
    lastRun?.stage === "failed" && { href: "/admin/autoblog", text: "The last auto-blog run failed" },
    backup && !backup.last && { href: "/admin/backups", text: "No backup has been made yet" },
    dbUsage && dbUsage.share >= 0.5 && { href: "/admin/neon", text: `${Math.round(dbUsage.share * 100)}% of this month's database transfer used` },
    security && security.failed7 > 0 && { href: "/admin/admin-secure", text: `${s1(security.failed7, "failed sign-in")} this week` },
    missing.length > 0 && { href: "/admin/settings", text: `${missing.join(", ")} not set up` },
  ].filter((t): t is { href: string; text: string } => Boolean(t));

  const figures: { href: string; label: string; value: string; note: React.ReactNode }[] = [
    { href: "/admin/analytics?range=30", label: "Visitors", value: n(cur.visitors), note: <Delta cur={cur.visitors} prev={prev.visitors} /> },
    { href: "/admin/analytics?range=30", label: "Page views", value: n(cur.views), note: <Delta cur={cur.views} prev={prev.views} /> },
    { href: "/admin/analytics?range=30", label: "From AI assistants", value: n(cur.ai), note: <Delta cur={cur.ai} prev={prev.ai} /> },
    { href: "/admin/leads", label: "Open leads", value: n(openLeads), note: `${won} won, ${lost} lost` },
    { href: "/admin/newsletter", label: "Subscribers", value: n(subs.active ?? 0), note: lastNewsletter ? `last email ${ago(lastNewsletter.at, now)}` : "nothing sent yet" },
    { href: "/admin/monitor", label: "Uptime this week", value: uptimeText(uptime?.uptime.week), note: uptime?.avgMs ? `${n(uptime.avgMs)} ms on average` : "no checks yet" },
  ];
  const when = (d: Date | string) => fmtTime(d as Date, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

  return (
    <>
      <PageHead title={fmtTime(nowDate, { weekday: "long", day: "numeric", month: "long" })} newHref="/admin/posts/new" newLabel="New post" />

      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-3 2xl:grid-cols-6">
        {figures.map((f) => (
          <li key={f.label} className="bg-ink-2">
            <Link href={f.href} className="block h-full px-5 py-4 -outline-offset-2 transition-colors hover:bg-ink-3/50">
              <span className="block text-sm text-dim">{f.label}</span>
              <span className="mt-1 block text-2xl font-semibold tracking-tight tabular-nums">{f.value}</span>
              <span className="mt-1 block truncate text-xs text-dim">{f.note}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-dim">Visits cover the last 30 days, compared with the 30 before.</p>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <section className={card}>
            <Head title="Traffic" href="/admin/analytics?range=30" link="Analytics" />
            {days.some((d) => d.views) ? <DailyChart days={days} /> : <None>No visits recorded yet. Bots and your own visits are never counted.</None>}
          </section>

          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className={card}>
              <Head title="Latest messages" href="/admin/leads" link="Leads" />
              {leads.recent.length ? (
                <ul className="-mx-2">
                  {leads.recent.map((m) => (
                    <li key={m.id}>
                      <Link href={`/admin/leads?lead=${m.id}`} className="flex items-baseline gap-3 rounded-md px-2 py-2 text-sm transition-colors hover:bg-ink-3/60">
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate ${m.read ? "" : "font-semibold"}`}>
                            {m.name}
                            {!m.read && <span className="sr-only"> (unread)</span>}
                          </span>
                          <span className="block truncate text-xs text-dim">
                            {queryLabel(m.type)}, <span className="capitalize">{m.stage}</span>
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-dim">{ago(m.createdAt, now)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <None>Messages from the contact form show up here.</None>
              )}
            </section>

            <section className={card}>
              <Head title="Most read pages" href="/admin/analytics?range=30" link="Analytics" />
              {analytics?.pages.length ? (
                <ol className="divide-y divide-line">
                  {analytics.pages.slice(0, 7).map((p) => (
                    <li key={p.path} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                      <span className="min-w-0 truncate" title={p.path}>
                        {p.title ?? p.path}
                      </span>
                      <span className="text-dim tabular-nums">{n(p.views)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <None>Nothing has been read yet.</None>
              )}
            </section>
          </div>

          {activity.length > 0 && (
            <section className={card}>
              <Head title="Recent activity" href="/admin/monitor" link="Monitor" />
              <ul className="space-y-1.5 text-sm">
                {activity.map((a) => (
                  <li key={a.id} className="flex items-baseline justify-between gap-3">
                    <span className={`min-w-0 truncate ${a.ok ? "" : "text-amber-300"}`}>{EVENT_LABEL[a.event] ?? a.event.replace(/_/g, " ")}</span>
                    <span className="shrink-0 text-xs text-dim">{ago(a.at, now)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="space-y-6">
          <section className={card}>
            <h2 className="mb-2 text-sm font-medium">To do</h2>
            {todo.length ? (
              <ul className="-mx-2">
                {todo.map((t) => (
                  <li key={t.text}>
                    <Link href={t.href} className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-ink-3/60">
                      {t.text} <ChevronRight aria-hidden className="size-4 shrink-0 text-dim" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <None>Nothing is waiting for you.</None>
            )}
          </section>

          <section className={card}>
            <h2 className="mb-2 text-sm font-medium">Posts</h2>
            <dl className="divide-y divide-line text-sm">
              <Line label="On the blog" href="/admin/posts">
                {counts.posts} live, {s1(counts.drafts, "draft")}
              </Line>
              <Line label="Auto-blog" href="/admin/autoblog">
                {!autoCfg?.enabled ? "off" : next?.inProgress ? "writing today's post" : next?.startsNow ? "starting now" : next ? `next ${when(next.publish)}` : "on"}
              </Line>
              {lastRun && (
                <Line label="Last run" href="/admin/autoblog">
                  <span title={lastRun.topic || undefined}>{lastRun.topic || lastRun.stage}</span>
                </Line>
              )}
              {scheduled.map((p) => (
                <Line key={p.id} label={when(p.publishedAt!)} href={`/admin/posts/${p.id}`}>
                  <span title={p.title}>{p.title}</span>
                </Line>
              ))}
              <Line label="SEO average" href="/admin/seo">
                {seo ? `${seo.average} of 100` : "–"}
              </Line>
            </dl>
          </section>

          <section className={card}>
            <h2 className="mb-2 text-sm font-medium">Site</h2>
            <dl className="divide-y divide-line text-sm">
              <Line label="Last backup" href="/admin/backups">
                {backup?.last ? ago(backup.last, now) : "none yet"}
              </Line>
              <Line label="Database transfer" href="/admin/neon">
                {dbUsage ? `${formatBytes(dbUsage.bytes)} of ${formatBytes(dbUsage.limit)}` : "–"}
              </Line>
              <Line label="Uptime, 30 days" href="/admin/monitor">
                {uptimeText(uptime?.uptime.month)}
              </Line>
              <Line label="Last sign-in" href="/admin/monitor">
                {security?.lastLogin ? ago(security.lastLogin.at, now) : "–"}
              </Line>
              <Line label="AI chat, 7 days" href="/admin/ai-insights?range=7">
                {insights?.total ? `${s1(insights.total, "question")}${insights.answeredPct == null ? "" : `, ${insights.answeredPct}% answered`}` : "no questions"}
              </Line>
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

/* ───────── small pieces ───────── */

const card = "rounded-xl border border-line bg-ink-2 p-5";

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (prev <= 0) return <>{cur > 0 ? "none the month before" : "none yet"}</>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return <>no change</>;
  return <span className={pct > 0 ? "text-ok" : "text-red-300"}>{pct > 0 ? `up ${pct}%` : `down ${-pct}%`}</span>;
}

function Head({ title, href, link }: { title: string; href: string; link: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-sm font-medium">{title}</h2>
      <Link href={href} className="text-xs text-dim underline-offset-4 transition-colors hover:text-paper hover:underline">
        {link}
      </Link>
    </div>
  );
}

function Line({ label, href, children }: { label: string; href: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-dim">{label}</dt>
      <dd className="min-w-0 truncate text-right">
        <Link href={href} className="underline-offset-4 hover:underline">
          {children}
        </Link>
      </dd>
    </div>
  );
}

const None = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-dim">{children}</p>;
