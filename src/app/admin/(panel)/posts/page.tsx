import { connection } from "next/server";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { ArrowDown, ExternalLink } from "lucide-react";
import { db, schema } from "@/db";
import { NoDb, PageHead, Segments } from "@/components/admin/PageHead";
import { Figure, Figures } from "@/components/admin/Figures";
import { LinkPager } from "@/components/admin/LinkPager";
import { fmtDuration, getPostStats, READ_DEPTH, type PostStat } from "@/lib/features/analytics";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

const RANGES = [7, 30, 90] as const;
const PER_PAGE = 20;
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
const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }) : "–");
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
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const asked = Number([sp.page].flat()[0]);
  const page = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, pages) : 1;
  const shown = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const t = stats?.totals;
  const href = (p: Partial<{ range: number; sort: Sort; status: Filter }>) => {
    const q = new URLSearchParams({ range: String(p.range ?? range), sort: p.sort ?? sort, status: p.status ?? filter });
    return `/admin/posts?${q}`;
  };

  return (
    <>
      <PageHead title="Blog posts" newHref="/admin/posts/new" newLabel="New post" />

      <Figures>
        <Figure label="Views" value={(t?.views ?? 0).toLocaleString("en-US")}>
          last {range} days
        </Figure>
        <Figure label="Readers" value={(t?.visitors ?? 0).toLocaleString("en-US")} />
        <Figure label="Average reading time" value={fmtDuration(t?.avgMs)} />
        <Figure label="Read to the end" value={t?.readRate == null ? "–" : `${t.readRate}%`}>
          scrolled {READ_DEPTH}% or more
        </Figure>
      </Figures>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Segments
          label="Status"
          items={(Object.keys(FILTERS) as Filter[]).map((f) => ({
            href: href({ status: f }),
            on: filter === f,
            label: (
              <>
                {FILTERS[f]} <span className="ml-0.5 text-xs text-dim tabular-nums">{counts[f]}</span>
              </>
            ),
          }))}
        />
        <Segments label="Date range" items={RANGES.map((r) => ({ href: href({ range: r }), label: `${r} days`, on: range === r }))} />
      </div>

      {rows.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line p-10 text-center text-dim">
          No posts yet. <Link href="/admin/posts/new" className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper">Write the first one</Link>
        </div>
      ) : (
        <div className="mt-4 relative overflow-x-auto rounded-xl border border-line bg-ink-2">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-line text-xs text-dim">
              <tr>
                <th className="px-4 py-2.5 font-normal" aria-sort={sort === "updated" ? "descending" : undefined}>
                  <Link href={href({ sort: "updated" })} className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-paper ${sort === "updated" ? "text-paper" : ""}`}>
                    Post {sort === "updated" && <ArrowDown aria-hidden className="size-3" />}
                  </Link>
                </th>
                <th className="px-3 py-2.5 font-normal" aria-sort={sort === "views" ? "descending" : undefined}>
                  <Link href={href({ sort: "views" })} className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-paper ${sort === "views" ? "text-paper" : ""}`}>
                    Views {sort === "views" && <ArrowDown aria-hidden className="size-3" />}
                  </Link>
                </th>
                <th className="px-3 py-2.5 font-normal">Readers</th>
                <th className="px-3 py-2.5 font-normal" aria-sort={sort === "time" ? "descending" : undefined}>
                  <Link href={href({ sort: "time" })} className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-paper ${sort === "time" ? "text-paper" : ""}`}>
                    Reading time {sort === "time" && <ArrowDown aria-hidden className="size-3" />}
                  </Link>
                </th>
                <th className="px-3 py-2.5 font-normal" aria-sort={sort === "read" ? "descending" : undefined}>
                  <Link href={href({ sort: "read" })} className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-paper ${sort === "read" ? "text-paper" : ""}`}>
                    Read to the end {sort === "read" && <ArrowDown aria-hidden className="size-3" />}
                  </Link>
                </th>
                <th className="px-3 py-2.5 font-normal" aria-sort={sort === "recent" ? "descending" : undefined}>
                  <Link href={href({ sort: "recent" })} className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-paper ${sort === "recent" ? "text-paper" : ""}`}>
                    Last visit {sort === "recent" && <ArrowDown aria-hidden className="size-3" />}
                  </Link>
                </th>
                <th className="px-4 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.id} className="align-middle hover:bg-ink-3/40">
                  <td className="max-w-[340px] px-4 py-3">
                    <div className="flex items-center gap-2">
                                            <Link href={`/admin/posts/${r.id}`} className="truncate font-medium hover:text-paper">
                        {r.title}
                      </Link>
                    </div>
                    <p className="mt-1 truncate text-xs text-dim tabular-nums">
                      {r.status === "draft" ? `Draft, edited ${fmtDate(r.updatedAt)}` : `${r.status === "scheduled" ? "Goes live" : "Published"} ${fmtDate(r.publishedAt)}`}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <span className="tabular-nums">{r.s.views.toLocaleString("en-US")}</span>
                    <p className="mt-0.5 text-xs text-dim">{r.s.allTimeViews.toLocaleString("en-US")} all time</p>
                  </td>
                  <td className="px-3 py-3 tabular-nums">{r.s.visitors.toLocaleString("en-US")}</td>
                  <td className="px-3 py-3 tabular-nums">{fmtDuration(r.s.avgMs)}</td>
                  <td className="px-3 py-3">
                    {r.s.readRate == null ? (
                      <span className="text-dim">–</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-ink-3">
                          <div className={`h-full rounded-full ${r.s.readRate >= 50 ? "bg-ok" : "bg-amber-400"}`} style={{ width: `${Math.max(r.s.readRate, 3)}%` }} />
                        </div>
                        <span className="text-xs tabular-nums">{r.s.readRate}%</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <span className="text-xs">{ago(r.s.lastViewed, now)}</span>
                    {r.s.topSource && <p className="mt-0.5 text-xs text-dim">mostly {SOURCE[r.s.topSource] ?? r.s.topSource}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-3 text-xs">
                      <Link href={`/admin/posts/${r.id}#analytics`} className="text-dim hover:text-paper">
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
          {list.length === 0 && <p className="px-4 py-6 text-sm text-dim">No posts with this status.</p>}
        </div>
      )}
      <LinkPager page={page} pages={pages} from={(page - 1) * PER_PAGE} size={PER_PAGE} total={list.length} href={(n) => `${href({})}&page=${n}`} className="mt-3" />
      <p className="mt-3 text-xs text-dim">Reading time counts only while the page is on screen, up to 30 minutes. Bots and your own visits aren&apos;t counted.</p>
    </>
  );
}
