import { connection } from "next/server";
import { db } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import ExcludeDevice from "@/components/admin/analytics/ExcludeDevice";
import HourChart from "@/components/admin/analytics/HourChart";
import LiveRefresh from "@/components/admin/analytics/LiveRefresh";
import TodayVisits from "@/components/admin/analytics/TodayVisits";
import { Figure, Figures } from "@/components/admin/Figures";
import { Breakdown, fmt, stayed, visitRow } from "@/components/admin/analytics/parts";
import { ANALYTICS_TZ, TODAY_VISITS, getToday, type TodayReport } from "@/lib/features/analytics";

// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

const clock = new Intl.DateTimeFormat("en-US", { timeZone: ANALYTICS_TZ, hour: "numeric", minute: "2-digit" });

export default async function TodayPage() {
  await connection(); // live data
  await requireAdmin();
  if (!db) return (<><PageHead title="Today" /><NoDb /></>);

  let data: TodayReport | null = null;
  let error = "";
  try {
    data = await getToday();
  } catch (err) {
    error = (err as Error).message;
  }
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: ANALYTICS_TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  return (
    <>
      <LiveRefresh />
      <PageHead title="Today" intro={`${day}. Starts again from zero at midnight, Dhaka time.`}>
        <ExcludeDevice />
      </PageHead>

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-400/5 p-5 text-sm">
          <p className="font-medium text-red-300">Couldn&apos;t load today&apos;s visits</p>
          <p className="mt-1 text-xs text-dim">{error}</p>
        </div>
      ) : data ? (
        <>
          <Figures>
            <Figure label="Page views" value={fmt(data.current.views)} />
            <Figure label="Visitors" value={fmt(data.current.visitors)} />
            <Figure label="Average time on page" value={data.avgMs ? stayed(data.avgMs) : "–"} />
            <Figure label="From AI assistants" value={fmt(data.current.ai)} />
          </Figures>

          <section className="mt-6 rounded-xl border border-line bg-ink-2 p-5">
            <h2 className="mb-1 text-sm font-medium">By the hour</h2>
            <HourChart hours={data.hours} now={data.hour} />
          </section>

          {data.current.views > 0 ? (
            <>
              <Breakdown data={data} />
              <section className="mt-6 rounded-xl border border-line bg-ink-2 p-5">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h2 className="text-sm font-medium">Every visit</h2>
                  {data.current.views > TODAY_VISITS && <span className="text-xs text-dim">latest {TODAY_VISITS}</span>}
                </div>
                <TodayVisits
                  rows={data.visits.map((v) => visitRow(v, clock.format(v.at)))}
                />
              </section>
            </>
          ) : (
            <p className="mt-6 text-sm text-dim">No one has visited yet today. Bots and your own visits are never counted.</p>
          )}
        </>
      ) : null}
    </>
  );
}
