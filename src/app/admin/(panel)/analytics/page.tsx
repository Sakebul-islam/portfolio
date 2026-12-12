import Form from "next/form";
import { connection } from "next/server";
import { db } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { NoDb, PageHead, Segments } from "@/components/admin/PageHead";
import { LinkPager } from "@/components/admin/LinkPager";
import DailyChart from "@/components/admin/analytics/DailyChart";
import ExcludeDevice from "@/components/admin/analytics/ExcludeDevice";
import OwnerNetworks from "@/components/admin/analytics/OwnerNetworks";
import { Figure, Figures } from "@/components/admin/Figures";
import { Breakdown, Change, fmt, visitRow } from "@/components/admin/analytics/parts";
import VisitTable from "@/components/admin/analytics/VisitTable";
import { ownerNetworkStatus } from "@/lib/features/owner-network";
import { clientInfo } from "@/lib/security";
import { ANALYTICS_TZ, RANGES, RETENTION_DAYS, getAnalytics, getVisits, type AnalyticsReport, type Range } from "@/lib/features/analytics";

// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function parseRange(v: string | string[] | undefined): Range {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return (RANGES as readonly number[]).includes(n) ? (n as Range) : 30;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string | string[]; q?: string | string[]; page?: string | string[] }> }) {
  await connection(); // live data
  await requireAdmin();
  const params = await searchParams;
  const range = parseRange(params.range);
  const q = one(params.q).trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(one(params.page))) || 1);
  if (!db) return (<><PageHead title="Analytics" /><NoDb /></>);

  let data: AnalyticsReport | null = null;
  let visits: Awaited<ReturnType<typeof getVisits>> = null;
  let error = "";
  try {
    [data, visits] = await Promise.all([getAnalytics(range), getVisits(range, page, q)]);
  } catch (err) {
    error = (err as Error).message;
  }
  const { ip } = await clientInfo();
  const network = await ownerNetworkStatus(ip).catch(() => null);

  return (
    <>
      <PageHead title="Analytics" intro={`Dhaka time. Visits, with their IP addresses, are deleted after ${RETENTION_DAYS} days. No cookies are used.`}>
        <ExcludeDevice />
        <Segments label="Date range" items={RANGES.map((r) => ({ href: `/admin/analytics?range=${r}`, label: `${r} days`, on: r === range }))} />
      </PageHead>
      {network && <OwnerNetworks {...network} />}

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-400/5 p-5 text-sm">
          <p className="font-medium text-red-300">Couldn&apos;t load analytics</p>
          <p className="mt-1 text-xs text-dim">{error}</p>
        </div>
      ) : !data?.hasData ? (
        <div className="rounded-xl border border-line bg-ink-2 p-5 text-sm">
          <p className="font-medium">No visits recorded yet</p>
          <p className="mt-1 text-dim">Numbers appear once people open the site. Bots and your own visits are never counted.</p>
        </div>
      ) : (
        <>
          <Report data={data} />
          {visits && <Visits visits={visits} range={range} q={q} />}
        </>
      )}
    </>
  );
}

const stamp = new Intl.DateTimeFormat("en-GB", { timeZone: ANALYTICS_TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

function Visits({ visits, range, q }: { visits: NonNullable<Awaited<ReturnType<typeof getVisits>>>; range: Range; q: string }) {
  const { rows, ...pager } = visits;
  const href = (n: number) => `/admin/analytics?${new URLSearchParams({ range: String(range), ...(q && { q }), ...(n > 1 && { page: String(n) }) })}`;
  return (
    <section id="visits" className="mt-6 rounded-xl border border-line bg-ink-2 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium">Every visit</h2>
        <Form action="/admin/analytics" scroll={false} className="flex w-full gap-2 sm:w-auto">
          <input type="hidden" name="range" value={range} />
          <input key={q} type="search" name="q" defaultValue={q} maxLength={100} aria-label="Search visits" placeholder="Search IP, city, page or browser" className="w-full rounded-lg border border-line bg-ink px-3.5 py-2 text-sm outline-none placeholder:text-dim/70 focus:border-paper/40 sm:w-72" />
          <button type="submit" className="shrink-0 rounded-lg border border-line px-3.5 text-sm text-dim hover:text-paper">
            Search
          </button>
        </Form>
      </div>
      {rows.length ? <VisitTable rows={rows.map((v) => visitRow(v, stamp.format(v.at)))} /> : <p className="py-4 text-sm text-dim">{q ? `No visit matches “${q}”.` : "No visits in this period."}</p>}
      <LinkPager {...pager} href={href} label="Visit pages" className="mt-3" />
    </section>
  );
}

function Report({ data }: { data: AnalyticsReport }) {
  const { range, current: c, previous: p } = data;
  const avg = c.views / range;
  const before = `${range} days before`;
  return (
    <>
      <Figures>
        <Figure label="Page views" value={fmt(c.views)}>
          <Change cur={c.views} prev={p.views}>{before}</Change>
        </Figure>
        <Figure label="Visitors" value={fmt(c.visitors)}>
          <Change cur={c.visitors} prev={p.visitors}>{before}</Change>
        </Figure>
        <Figure label="Views per day" value={avg < 10 ? avg.toFixed(1) : fmt(Math.round(avg))}>
          {c.visitors > 0 && `${(c.views / c.visitors).toFixed(1)} per visitor`}
        </Figure>
        <Figure label="From AI assistants" value={fmt(c.ai)}>
          <Change cur={c.ai} prev={p.ai}>{before}</Change>
        </Figure>
      </Figures>

      <section className="mt-6 rounded-xl border border-line bg-ink-2 p-5">
        <h2 className="mb-3 text-sm font-medium">Daily traffic</h2>
        <DailyChart days={data.days} />
      </section>

      <Breakdown data={data} />
    </>
  );
}
