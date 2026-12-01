import { connection } from "next/server";
import Link from "next/link";
import { and, asc, count, desc, eq, gt, isNotNull, lte, notInArray } from "drizzle-orm";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BotMessageSquare,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Database,
  DatabaseBackup,
  ExternalLink,
  Eye,
  Globe2,
  KanbanSquare,
  Mail,
  PenLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users,
  type LucideIcon,
} from "lucide-react";
import { db, schema } from "@/db";
import DailyChart from "@/components/admin/analytics/DailyChart";
import Sparkline from "@/components/admin/dashboard/Sparkline";
import { getSetting, getSettings } from "@/lib/settings";
import { getAnalytics } from "@/lib/features/analytics";
import { getInsights } from "@/lib/features/ai-insights";
import { getSecurityOverview, getUptimeOverview, uptimeText } from "@/lib/features/monitor";
import { backupStatus } from "@/lib/features/backups";
import { DB_ALERT_AT, formatBytes, getDbUsage } from "@/lib/features/db-usage";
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

const SOURCE_LABEL: Record<string, string> = {
  search: "Search engines",
  ai: "AI assistants",
  social: "Social media",
  dev: "Dev communities",
  email: "Email",
  referral: "Other websites",
  direct: "Direct / bookmarks",
};
const STAGE_STYLE: Record<string, string> = {
  new: "bg-volt/15 text-volt",
  talking: "bg-iris/15 text-iris",
  proposal: "bg-amber-400/15 text-amber-300",
  won: "bg-emerald-400/15 text-emerald-300",
  lost: "bg-ink-3 text-dim",
};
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

const flag = (code: string) =>
  /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "🌐";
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
function delta(cur: number, prev: number) {
  if (!prev) return cur ? { text: "new", up: true } : null;
  const p = Math.round(((cur - prev) / prev) * 100);
  return { text: `${p > 0 ? "+" : ""}${p}%`, up: p >= 0 };
}

export default async function Dashboard() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  const nowDate = new Date(); // request time (after connection())
  const now = nowDate.getTime();

  const cfg = await getSettings(["ai.geminiKey", "email.gmailUser", "email.gmailAppPassword", "media.cloudName", "media.apiKey", "media.apiSecret", "profile.name", "seo.siteUrl"]);

  const [analytics, insights, uptime, security, backup, newsletterHistory, autoCfg, runs, counts, leads, subs, scheduled, recentPosts, seoAudits, activity, pendingTestimonials] =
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
            ]).then(([byStage, [due], recent]) => ({ byStage: Object.fromEntries(byStage.map((r) => [r.stage, r.n])) as Record<string, number>, due: due.n, recent })),
            { byStage: {} as Record<string, number>, due: 0, recent: [] },
          )
        : { byStage: {} as Record<string, number>, due: 0, recent: [] },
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
      db
        ? safe(
            db
              .select({ id: schema.posts.id, title: schema.posts.title, slug: schema.posts.slug, published: schema.posts.published, publishedAt: schema.posts.publishedAt, updatedAt: schema.posts.updatedAt })
              .from(schema.posts)
              .orderBy(desc(schema.posts.updatedAt))
              .limit(4),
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
  const sourceTotal = (analytics?.sources ?? []).reduce((s, x) => s + x.visitors, 0);
  const openLeads = ["new", "talking", "proposal"].reduce((s, k) => s + (leads.byStage[k] ?? 0), 0);
  const won = leads.byStage.won ?? 0;
  const lost = leads.byStage.lost ?? 0;

  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(nowDate));
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = (cfg["profile.name"] || "Sakebul").split(" ")[0];

  const kpis: { href: string; label: string; value: string; icon: LucideIcon; sub: string; d?: ReturnType<typeof delta>; spark?: number[]; accent?: boolean }[] = [
    { href: "/admin/analytics?range=30", label: "Visitors · 30 days", value: n(cur.visitors), icon: Users, sub: "unique visitors", d: delta(cur.visitors, prev.visitors), spark: days.map((x) => x.visitors) },
    { href: "/admin/analytics?range=30", label: "Page views · 30 days", value: n(cur.views), icon: Eye, sub: cur.visitors ? `${(cur.views / Math.max(cur.visitors, 1)).toFixed(1)} per visitor` : "pages viewed", d: delta(cur.views, prev.views), spark: days.map((x) => x.views) },
    { href: "/admin/analytics?range=30", label: "From AI assistants", value: n(cur.ai), icon: Sparkles, sub: "ChatGPT, Perplexity, Claude…", d: delta(cur.ai, prev.ai), spark: days.map((x) => x.ai), accent: true },
    { href: "/admin/leads", label: "Open leads", value: n(openLeads), icon: KanbanSquare, sub: leads.due ? `${leads.due} follow-up${leads.due === 1 ? "" : "s"} due` : `${won} won · ${lost} lost` },
    { href: "/admin/newsletter", label: "Subscribers", value: n(subs.active ?? 0), icon: Mail, sub: subs.pending ? `${subs.pending} waiting to confirm` : "confirmed readers" },
    {
      href: "/admin/monitor",
      label: "Uptime · 7 days",
      value: uptimeText(uptime?.uptime.week),
      icon: Activity,
      sub: uptime?.avgMs ? `avg ${n(uptime.avgMs)} ms response` : "no checks yet (live site)",
    },
  ];

  const health = [
    { label: "Database", ok: Boolean(db), hint: "DATABASE_URL" },
    { label: "Gemini AI", ok: Boolean(cfg["ai.geminiKey"]), hint: "Settings → AI assistant" },
    { label: "Gmail", ok: Boolean(cfg["email.gmailUser"] && cfg["email.gmailAppPassword"]), hint: "Settings → Contact form email" },
    { label: "Cloudinary", ok: Boolean(cfg["media.cloudName"] && cfg["media.apiKey"] && cfg["media.apiSecret"]), hint: "Settings → Image uploads" },
  ];
  const siteUrl = (cfg["seo.siteUrl"] || "https://sakebul.com").replace(/\/$/, "");
  const geminiSetting = await safe(getSetting("ai.model"), "");

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <header className="relative overflow-hidden rounded-2xl border border-line bg-ink-2 p-6 sm:p-7">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-volt/10 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 size-72 rounded-full bg-iris/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="font-mono text-xs tracking-wider text-dim uppercase">{fmtTime(nowDate, { weekday: "long", day: "numeric", month: "long" })} · Dhaka</p>
            <h1 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">
              {greeting}, {firstName}
              <span className="text-volt">.</span>
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-dim">
              {cur.views
                ? `${n(cur.visitors)} people visited in the last 30 days${cur.ai ? `, ${n(cur.ai)} of them via AI assistants` : ""}.`
                : "Your site's activity, content and health — all in one place."}{" "}
              {openLeads ? `${openLeads} open lead${openLeads === 1 ? "" : "s"} waiting.` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/posts/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink">
              <PenLine className="size-4" /> New post
            </Link>
            <Link href="/admin/leads" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm hover:border-paper/30">
              <KanbanSquare className="size-4 text-dim" /> Leads
            </Link>
            <a href={siteUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm hover:border-paper/30">
              <ExternalLink className="size-4 text-dim" /> View site
            </a>
          </div>
        </div>
      </header>

      {/* ── KPIs ── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {kpis.map((k) => (
          <Link
            key={k.label}
            href={k.href}
            className={`group relative overflow-hidden rounded-xl border bg-ink-2 p-4 transition hover:-translate-y-0.5 ${k.accent ? "border-volt/30 hover:border-volt/60" : "border-line hover:border-paper/25"}`}
          >
            <div className="flex items-center justify-between gap-2 text-dim">
              <span className="text-xs">{k.label}</span>
              <k.icon className={`size-4 transition ${k.accent ? "text-volt" : "group-hover:text-paper"}`} />
            </div>
            <div className="mt-3 flex items-end justify-between gap-2">
              <p className="text-3xl font-medium tracking-tight tabular-nums">{k.value}</p>
              {k.d && (
                <span className={`mb-1 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] ${k.d.up ? "bg-volt/10 text-volt" : "bg-red-400/10 text-red-300"}`}>
                  {k.d.up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
                  {k.d.text}
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-xs text-dim">{k.sub}</p>
            {k.spark && k.spark.some((v) => v > 0) && <Sparkline values={k.spark} className="mt-3 h-9 w-full" color={k.accent ? "var(--volt)" : "var(--iris)"} />}
          </Link>
        ))}
      </div>

      {/* ── Traffic ── */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0 rounded-xl border border-line bg-ink-2 p-5">
          <Head title="Traffic · last 30 days" href="/admin/analytics?range=30" link="Full analytics" />
          {days.some((d) => d.views) ? (
            <DailyChart days={days} />
          ) : (
            <Empty icon={Eye} text="No visits recorded yet. Once the site is live, every real visit shows up here (bots and your own visits are never counted)." />
          )}
        </section>

        <section className="rounded-xl border border-line bg-ink-2 p-5">
          <Head title="Where visitors come from" href="/admin/analytics?range=30" />
          {sourceTotal ? (
            <ul className="space-y-3">
              {analytics!.sources.slice(0, 6).map((s) => {
                const pct = Math.round((s.visitors / sourceTotal) * 100);
                return (
                  <li key={s.source}>
                    <div className="flex justify-between text-sm">
                      <span className={s.source === "ai" ? "text-volt" : ""}>{SOURCE_LABEL[s.source] ?? s.source}</span>
                      <span className="font-mono text-xs text-dim">
                        {n(s.visitors)} · {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-3">
                      <div className={`h-full rounded-full ${s.source === "ai" ? "bg-volt" : "bg-iris/70"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty icon={Globe2} text="Sources appear with your first visitors." />
          )}
          {!!analytics?.countries.length && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-xs text-dim">Top countries</p>
              <div className="flex flex-wrap gap-1.5">
                {analytics.countries.slice(0, 6).map((c) => (
                  <span key={c.code || "xx"} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-xs">
                    <span>{flag(c.code)}</span>
                    {c.code || "?"} <span className="font-mono text-dim">{n(c.visitors)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ── Content + AI ── */}
      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <section className="rounded-xl border border-line bg-ink-2 p-5">
          <Head title="Top pages · 30 days" href="/admin/analytics?range=30" />
          {analytics?.pages.length ? (
            <ol className="space-y-2.5">
              {analytics.pages.slice(0, 6).map((p, i) => {
                const max = analytics.pages[0].views || 1;
                return (
                  <li key={p.path} className="relative">
                    <div className="absolute inset-y-0 left-0 rounded-md bg-volt/[0.07]" style={{ width: `${(p.views / max) * 100}%` }} />
                    <div className="relative flex items-center gap-3 px-2 py-1.5 text-sm">
                      <span className="w-4 font-mono text-xs text-dim">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate">{p.title ?? p.path}</span>
                      <span className="font-mono text-xs text-dim">{n(p.views)}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <Empty icon={Eye} text="Your most-read pages will be listed here." />
          )}
        </section>

        <section className="rounded-xl border border-line bg-ink-2 p-5">
          <Head title="Content" href="/admin/calendar" link="Calendar" />
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Live posts" value={counts.posts} />
            <Stat label="Drafts" value={counts.drafts} />
            <Stat label="Projects" value={counts.projects} />
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <Row icon={CalendarClock} label="Auto-blog">
              {autoCfg?.enabled ? (
                next ? (
                  <>
                    {next.inProgress ? "today's post is being made" : next.startsNow ? (next.retry ? "new try for today starting" : "today's post starting") : "next post"}{" "}
                    {!next.inProgress && !next.startsNow && (
                      <b className="font-medium text-paper">{fmtTime(next.publish, { weekday: "short", hour: "numeric", minute: "2-digit" })}</b>
                    )}
                  </>
                ) : (
                  "on"
                )
              ) : (
                <span className="text-amber-300">off</span>
              )}
            </Row>
            {lastRun && (
              <Row icon={Sparkles} label="Last run">
                <span className="truncate">
                  {lastRun.topic || "—"} · <span className={lastRun.stage === "failed" ? "text-red-300" : "text-dim"}>{lastRun.stage}</span>
                </span>
              </Row>
            )}
            <Row icon={Stethoscope} label="SEO score">
              {seo ? (
                <>
                  <b className={`font-medium ${seo.average >= 80 ? "text-volt" : "text-amber-300"}`}>{seo.average}/100</b>
                  {seo.needsWork ? <span className="text-dim"> · {seo.needsWork} need work</span> : null}
                </>
              ) : (
                "—"
              )}
            </Row>
            <Row icon={Mail} label="Newsletter">
              {lastNewsletter ? (
                <span className="truncate">
                  last sent {ago(lastNewsletter.at, now)} · {lastNewsletter.sent} reader{lastNewsletter.sent === 1 ? "" : "s"}
                </span>
              ) : (
                <span className="text-dim">nothing sent yet</span>
              )}
            </Row>
          </div>
          {scheduled.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="mb-2 text-xs text-dim">Scheduled</p>
              <ul className="space-y-1.5 text-sm">
                {scheduled.map((s) => (
                  <li key={s.id}>
                    <Link href={`/admin/posts/${s.id}`} className="flex justify-between gap-3 hover:text-volt">
                      <span className="truncate">{s.title}</span>
                      <span className="shrink-0 font-mono text-xs text-dim">{fmtTime(s.publishedAt!, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-line bg-ink-2 p-5 lg:col-span-2 xl:col-span-1">
          <Head title="AI assistant · 7 days" href="/admin/ai-insights?range=7" />
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Questions" value={insights?.total ?? 0} />
            <Stat label="Answered" value={insights?.answeredPct == null ? "—" : `${insights.answeredPct}%`} />
            <Stat label="Avg reply" value={insights?.avgMs ? `${(insights.avgMs / 1000).toFixed(1)}s` : "—"} />
          </div>
          {insights?.unanswered.length ? (
            <div className="mt-4">
              <p className="mb-2 text-xs text-dim">Couldn&apos;t answer — teach it</p>
              <ul className="space-y-1.5 text-sm">
                {insights.unanswered.slice(0, 3).map((q) => (
                  <li key={q.id} className="truncate rounded-md border border-line px-2.5 py-1.5">
                    “{q.question}”
                  </li>
                ))}
              </ul>
            </div>
          ) : insights?.top.length ? (
            <div className="mt-4">
              <p className="mb-2 text-xs text-dim">Most asked</p>
              <ul className="space-y-1.5 text-sm">
                {insights.top.slice(0, 3).map((q) => (
                  <li key={q.question} className="flex justify-between gap-3">
                    <span className="truncate">“{q.question}”</span>
                    <span className="font-mono text-xs text-dim">×{q.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Empty icon={BotMessageSquare} text="Questions visitors ask “Ask my AI” will appear here." />
          )}
          <p className="mt-4 truncate text-xs text-dim">Model: {geminiSetting || "gemini-3.5-flash-lite"} (auto-fallback)</p>
        </section>
      </div>

      {/* ── People + health ── */}
      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <section className="rounded-xl border border-line bg-ink-2 p-5">
          <Head title="Latest messages & leads" href="/admin/leads" link="Board" />
          {leads.recent.length ? (
            <ul className="divide-y divide-line">
              {leads.recent.map((m) => (
                <li key={m.id}>
                  <Link href={`/admin/leads?lead=${m.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:text-volt">
                    <span className={`size-1.5 shrink-0 rounded-full ${m.read ? "bg-transparent" : "bg-volt"}`} aria-label={m.read ? undefined : "unread"} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{m.name}</span>
                      <span className="block truncate text-xs text-dim">
                        {queryLabel(m.type)} · {ago(m.createdAt, now)}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] capitalize ${STAGE_STYLE[m.stage] ?? STAGE_STYLE.new}`}>{m.stage}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={KanbanSquare} text="Contact-form messages land here as leads." />
          )}
          {pendingTestimonials > 0 && (
            <Link href="/admin/testimonials" className="mt-3 flex items-center justify-between rounded-lg border border-volt/30 bg-volt/[0.06] px-3 py-2 text-sm">
              {pendingTestimonials} testimonial{pendingTestimonials === 1 ? "" : "s"} waiting for approval <ChevronRight className="size-4" />
            </Link>
          )}
        </section>

        <section className="rounded-xl border border-line bg-ink-2 p-5">
          <Head title="Site health" href="/admin/monitor" link="Monitor" />
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Uptime 24h" value={uptimeText(uptime?.uptime.day)} />
            <Stat label="Uptime 30d" value={uptimeText(uptime?.uptime.month)} />
            <Stat label="p95 speed" value={uptime?.p95Ms ? `${n(uptime.p95Ms)}ms` : "—"} />
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <Row icon={DatabaseBackup} label="Backup">
              {backup?.last ? (
                <>
                  {ago(backup.last, now)}
                  {backup.next && (
                    <span className="text-dim"> · next {fmtTime(backup.next, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}</span>
                  )}
                </>
              ) : (
                <span className="text-amber-300">none yet</span>
              )}
            </Row>
            <Row icon={Database} label="DB transfer">
              {dbUsage ? (
                <Link
                  href="/admin/neon"
                  className={`whitespace-nowrap hover:underline ${dbUsage.share >= DB_ALERT_AT ? "text-red-300" : dbUsage.share >= 0.5 ? "text-amber-300" : ""}`}
                  title={`Data sent from the database to the site this month (Neon free plan: 5 GB; past it every query is refused). ${dbUsage.source === "neon" ? "Exact figure from Neon." : "Measured by the site; add a Neon API key for Neon's exact figure."}`}
                >
                  {formatBytes(dbUsage.bytes)} <span className="text-dim">/ {formatBytes(dbUsage.limit)} this month</span>
                </Link>
              ) : (
                "—"
              )}
            </Row>
            <Row icon={security && security.failed7 > 0 ? ShieldAlert : ShieldCheck} label="Sign-ins">
              {security ? (
                <>
                  <span className={`whitespace-nowrap ${security.failed7 ? "text-amber-300" : ""}`}>{security.failed7} failed</span>
                  {security.lastLogin && <span className="whitespace-nowrap text-dim"> · in {ago(security.lastLogin.at, now)}</span>}
                </>
              ) : (
                "—"
              )}
            </Row>
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
            {health.map((h) => (
              <li key={h.label} title={h.ok ? undefined : `Set it in ${h.hint}`} className="flex items-center gap-2 text-xs">
                {h.ok ? <CheckCircle2 className="size-3.5 text-volt" /> : <CircleDashed className="size-3.5 text-amber-300" />}
                <span className={h.ok ? "" : "text-amber-300"}>{h.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-line bg-ink-2 p-5 lg:col-span-2 xl:col-span-1">
          <Head title="Recent activity" href="/admin/monitor" />
          {activity.length || recentPosts.length ? (
            <ul className="space-y-3">
              {recentPosts.slice(0, 2).map((p) => (
                <li key={p.id} className="flex items-start gap-3 text-sm">
                  <PenLine className="mt-0.5 size-4 shrink-0 text-iris" />
                  <Link href={`/admin/posts/${p.id}`} className="min-w-0 flex-1 hover:text-volt">
                    <span className="block truncate">{p.title}</span>
                    <span className="text-xs text-dim">
                      {p.published ? (p.publishedAt && p.publishedAt > nowDate ? "Scheduled" : "Published") : "Draft"} · edited {ago(p.updatedAt, now)}
                    </span>
                  </Link>
                </li>
              ))}
              {activity.map((a) => (
                <li key={a.id} className="flex items-start gap-3 text-sm">
                  {a.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-volt" /> : <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{EVENT_LABEL[a.event] ?? a.event.replace(/_/g, " ")}</span>
                    <span className="text-xs text-dim">{ago(a.at, now)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={Activity} text="Sign-ins, backups and changes will show up here." />
          )}
        </section>
      </div>
    </div>
  );
}

/* ───────── small pieces ───────── */

function Head({ title, href, link = "Open" }: { title: string; href: string; link?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-sm font-medium">{title}</h2>
      <Link href={href} className="inline-flex items-center gap-0.5 text-xs text-dim transition hover:text-volt">
        {link} <ChevronRight className="size-3.5" />
      </Link>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-line bg-ink/40 px-2 py-3">
      <p className="text-xl font-medium tabular-nums">{typeof value === "number" ? value.toLocaleString("en-US") : value}</p>
      <p className="mt-0.5 text-[11px] text-dim">{label}</p>
    </div>
  );
}

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="size-4 shrink-0 text-dim" />
      <span className="w-24 shrink-0 text-dim">{label}</span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-1 overflow-hidden text-right [&>a]:truncate [&>span]:truncate">{children}</span>
    </div>
  );
}

function Empty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-dim">
      <Icon className="size-5" />
      {text}
    </div>
  );
}
