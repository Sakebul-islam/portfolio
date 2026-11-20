import { connection } from "next/server";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { BookOpenCheck, Clock3, ExternalLink, Eye, Trophy, Users } from "lucide-react";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import Sparkline from "@/components/admin/dashboard/Sparkline";
import { fmtDuration, getPostStats, READ_DEPTH, type PostStat } from "@/lib/features/analytics";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

const RANGES = [7, 30, 90] as const;
const SORTS = {
  views: "Most viewed",
  time: "Longest read",
  read: "Best read-through",
  recent: "Last visited",
  updated: "Recently edited",
} as const;
type Sort = keyof typeof SORTS;
const FILTERS = { all: "All", published: "Published", scheduled: "Scheduled", draft: "Drafts" } as const;
type Filter = keyof typeof FILTERS;

const SOURCE: Record<string, string> = { search: "Search", ai: "AI", social: "Social", dev: "Dev", email: "Email", referral: "Referral", direct: "Direct" };
const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }) : "—");
function ago(d: Date | null, now: number) {
  if (!d) return "never";
  const m = Math.round((now - d.getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

export default async function PostsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  const nowDate = new Date();
  const now = nowDate.getTime();
  if (!db) return (<><PageHead title="Blog posts" /><NoDb /></>);

  const sp = await searchParams;
  const range = (RANGES as readonly number[]).includes(Number(sp.range)) ? (Number(sp.range) as (typeof RANGES)[number]) : 30;
  const sort: Sort = (String(sp.sort ?? "") in SORTS ? sp.sort : "views") as Sort;
  const filter: Filter = (String(sp.status ?? "") in FILTERS ? sp.status : "all") as Filter;

  const [rows, stats] = await Promise.all([
    db
      .select({
        id: schema.posts.id,
        title: schema.posts.title,
        slug: schema.posts.slug,
        published: schema.posts.published,
        publishedAt: schema.posts.publishedAt,
        updatedAt: schema.posts.updatedAt,
        tags: schema.posts.tags,
      })
      .from(schema.posts)
      .orderBy(desc(schema.posts.updatedAt)),
    getPostStats(range).catch((err) => {
      console.error("[posts] stats", err);
      return null;
    }),
  ]);

  const statusOf = (r: (typeof rows)[number]): "published" | "scheduled" | "draft" =>
    r.published && r.publishedAt && r.publishedAt > nowDate ? "scheduled" : r.published ? "published" : "draft";
  const empty: PostStat = { slug: "", views: 0, visitors: 0, avgMs: null, readRate: null, avgScroll: null, allTimeViews: 0, lastViewed: null, trend: Array(14).fill(0), topSource: null };
  const list = rows
    .map((r) => ({ ...r, status: statusOf(r), s: stats?.posts.get(r.slug) ?? { ...empty, slug: r.slug } }))
    .filter((r) => filter === "all" || r.status === filter)
    .sort((a, b) => {
      switch (sort) {
        case "views":
          return b.s.views - a.s.views || b.s.allTimeViews - a.s.allTimeViews;
        case "time":
          return (b.s.avgMs ?? -1) - (a.s.avgMs ?? -1);
        case "read":
          return (b.s.readRate ?? -1) - (a.s.readRate ?? -1);
        case "recent":
          return (b.s.lastViewed?.getTime() ?? 0) - (a.s.lastViewed?.getTime() ?? 0);
        default:
          return b.updatedAt.getTime() - a.updatedAt.getTime();
      }
    });

  const counts = { all: rows.length, published: 0, scheduled: 0, draft: 0 } as Record<Filter, number>;
  for (const r of rows) counts[statusOf(r)]++;
  const best = [...rows].map((r) => ({ r, s: stats?.posts.get(r.slug) })).sort((a, b) => (b.s?.views ?? 0) - (a.s?.views ?? 0))[0];
  const t = stats?.totals;
  const href = (p: Partial<{ range: number; sort: Sort; status: Filter }>) => {
    const q = new URLSearchParams({ range: String(p.range ?? range), sort: p.sort ?? sort, status: p.status ?? filter });
    return `/admin/posts?${q}`;
  };

  return (
    <>
      <PageHead title="Blog posts" newHref="/admin/posts/new" newLabel="New post" />

      {/* Summary */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi icon={Eye} label={`Blog views · ${range} days`} value={(t?.views ?? 0).toLocaleString("en-US")} sub="article page views" />
        <Kpi icon={Users} label="Readers" value={(t?.visitors ?? 0).toLocaleString("en-US")} sub="unique visitors to articles" />
        <Kpi icon={Clock3} label="Avg time on article" value={fmtDuration(t?.avgMs)} sub="time the page was actually visible" />
        <Kpi icon={BookOpenCheck} label="Read-through" value={t?.readRate == null ? "—" : `${t.readRate}%`} sub={`readers who scrolled ${READ_DEPTH}%+ of a post`} />
        <Link href={best?.s?.views ? `/admin/posts/${best.r.id}#analytics` : "#"} className="group rounded-xl border border-volt/30 bg-ink-2 p-4 transition hover:border-volt/60">
          <div className="flex items-center justify-between text-xs text-dim">
            Top post · {range} days <Trophy className="size-4 text-volt" />
          </div>
          <p className="mt-3 line-clamp-2 text-sm font-medium group-hover:text-volt">{best?.s?.views ? best.r.title : "No views yet"}</p>
          <p className="mt-1 text-xs text-dim">{best?.s?.views ? `${best.s.views} views · ${fmtDuration(best.s.avgMs)} avg` : "Data appears as people read"}</p>
        </Link>
      </div>

      {/* Controls */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <Link key={f} href={href({ status: f })} className={chip(filter === f)}>
              {FILTERS[f]} <span className="font-mono text-[11px] opacity-60">{counts[f]}</span>
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGES.map((r) => (
            <Link key={r} href={href({ range: r })} className={chip(range === r)}>
              {r} days
            </Link>
          ))}
          <span className="mx-1 h-5 w-px bg-line" />
          {(Object.keys(SORTS) as Sort[]).map((s) => (
            <Link key={s} href={href({ sort: s })} className={chip(sort === s)}>
              {SORTS[s]}
            </Link>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line p-10 text-center text-dim">
          No posts yet. <Link href="/admin/posts/new" className="text-volt">Write your first one →</Link>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-ink-2 text-xs text-dim">
              <tr>
                <th className="px-4 py-3 font-medium">Post</th>
                <th className="px-3 py-3 font-medium">Views · {range}d</th>
                <th className="px-3 py-3 font-medium">Readers</th>
                <th className="px-3 py-3 font-medium" title="Average time the article was visible on screen">
                  Avg time
                </th>
                <th className="px-3 py-3 font-medium" title={`Readers who scrolled at least ${READ_DEPTH}% of the article`}>
                  Read-through
                </th>
                <th className="px-3 py-3 font-medium">Last visit</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.map((r) => (
                <tr key={r.id} className="align-middle hover:bg-ink-2/60">
                  <td className="max-w-[340px] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Status status={r.status} />
                      <Link href={`/admin/posts/${r.id}`} className="truncate font-medium hover:text-volt">
                        {r.title}
                      </Link>
                    </div>
                    <p className="mt-1 truncate font-mono text-[11px] text-dim">
                      {r.status === "draft" ? `edited ${fmtDate(r.updatedAt)}` : `${r.status === "scheduled" ? "goes live" : "published"} ${fmtDate(r.publishedAt)}`} · /blog/{r.slug}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <span className="w-10 font-medium tabular-nums">{r.s.views.toLocaleString("en-US")}</span>
                      <Sparkline values={r.s.trend} className="h-6 w-20" color={r.s.views ? "var(--volt)" : "var(--line)"} />
                    </div>
                    <p className="mt-0.5 text-[11px] text-dim">{r.s.allTimeViews.toLocaleString("en-US")} all time</p>
                  </td>
                  <td className="px-3 py-3 tabular-nums">{r.s.visitors.toLocaleString("en-US")}</td>
                  <td className="px-3 py-3 tabular-nums">{fmtDuration(r.s.avgMs)}</td>
                  <td className="px-3 py-3">
                    {r.s.readRate == null ? (
                      <span className="text-dim">—</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-ink-3">
                          <div className={`h-full rounded-full ${r.s.readRate >= 50 ? "bg-volt" : "bg-amber-400"}`} style={{ width: `${Math.max(r.s.readRate, 3)}%` }} />
                        </div>
                        <span className="font-mono text-xs tabular-nums">{r.s.readRate}%</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <span className="text-xs">{ago(r.s.lastViewed, now)}</span>
                    {r.s.topSource && <p className="mt-0.5 text-[11px] text-dim">mostly {SOURCE[r.s.topSource] ?? r.s.topSource}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-3 text-xs">
                      <Link href={`/admin/posts/${r.id}#analytics`} className="text-dim hover:text-volt">
                        Stats
                      </Link>
                      {r.status === "published" && (
                        <a href={`/blog/${r.slug}`} target="_blank" rel="noreferrer" aria-label={`View “${r.title}” on the site`} className="text-dim hover:text-paper">
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                      <Link href={`/admin/posts/${r.id}`} className="rounded-md border border-line px-2.5 py-1 hover:border-paper/30">
                        Edit
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-dim">
        Time on article counts only while the page is visible (background tabs don&apos;t count; capped at 30 min). Read-through = readers who scrolled at least {READ_DEPTH}% of the
        post. Bots and your own visits are never counted.
      </p>
    </>
  );
}

const chip = (on: boolean) =>
  `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${on ? "border-volt bg-volt/10 text-volt" : "border-line text-dim hover:border-paper/30 hover:text-paper"}`;

function Status({ status }: { status: "published" | "scheduled" | "draft" }) {
  const style = { published: "bg-volt", scheduled: "border border-volt bg-transparent", draft: "bg-dim/50" }[status];
  return <span title={status[0].toUpperCase() + status.slice(1)} aria-label={status} className={`size-2 shrink-0 rounded-full ${style}`} />;
}

function Kpi({ icon: Icon, label, value, sub }: { icon: typeof Eye; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-line bg-ink-2 p-4">
      <div className="flex items-center justify-between text-xs text-dim">
        {label} <Icon className="size-4" />
      </div>
      <p className="mt-3 text-3xl font-medium tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-dim">{sub}</p>
    </div>
  );
}
