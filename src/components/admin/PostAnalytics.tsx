import { BarChart3, BookOpenCheck, Clock3, ExternalLink, Eye, History, Users } from "lucide-react";
import DailyChart from "@/components/admin/analytics/DailyChart";
import { fmtDuration, READ_DEPTH, type PostDetail } from "@/lib/features/analytics";

const SOURCE: Record<string, string> = {
  search: "Search engines",
  ai: "AI assistants",
  social: "Social media",
  dev: "Dev communities",
  email: "Email",
  referral: "Other websites",
  direct: "Direct / bookmarks",
};
const DEVICE: Record<string, string> = { mobile: "📱 Mobile", tablet: "📲 Tablet", desktop: "💻 Desktop" };
const flag = (code: string) => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "🌐");
const fmt = (d: Date | null) => (d ? d.toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
function ago(d: Date, now: number) {
  const m = Math.round((now - d.getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

/** Analytics for one blog post — shown under the editor (anchor #analytics). */
export default function PostAnalytics({ detail, slug, live, now, days = 30 }: { detail: PostDetail | null; slug: string; live: boolean; now: number; days?: number }) {
  const card = "rounded-xl border border-line bg-ink-2 p-5";
  return (
    <section id="analytics" className="mt-10 scroll-mt-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-medium">
            <BarChart3 className="size-5 text-volt" /> Post analytics
          </h2>
          <p className="mt-1 text-sm text-dim">Last {days} days · times in Dhaka · bots and your own visits are never counted.</p>
        </div>
        {live && (
          <a href={`/blog/${slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-dim hover:text-volt">
            View live <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>

      {!detail || detail.allTimeViews === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-10 text-center text-sm text-dim">
          {live ? "No visits yet. As soon as people read this post, views, reading time and scroll depth appear here." : "Analytics start once this post is published."}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Kpi icon={Eye} label="Views" value={detail.views.toLocaleString("en-US")} sub={`${detail.allTimeViews.toLocaleString("en-US")} all time`} />
            <Kpi icon={Users} label="Readers" value={detail.visitors.toLocaleString("en-US")} sub="unique visitors" />
            <Kpi icon={Clock3} label="Avg time on page" value={fmtDuration(detail.avgMs)} sub={detail.medianMs != null ? `median ${fmtDuration(detail.medianMs)}` : "visible time only"} />
            <Kpi icon={BookOpenCheck} label="Read-through" value={detail.readRate == null ? "—" : `${detail.readRate}%`} sub={`scrolled ${READ_DEPTH}%+ of the post`} />
            <Kpi icon={History} label="Last visit" value={detail.lastViewed ? ago(detail.lastViewed, now) : "—"} sub={detail.lastViewed ? fmt(detail.lastViewed) : ""} />
            <Kpi icon={History} label="First visit" value={detail.firstViewed ? ago(detail.firstViewed, now) : "—"} sub={detail.firstViewed ? fmt(detail.firstViewed) : ""} />
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className={`${card} min-w-0`}>
              <h3 className="mb-3 text-sm font-medium">Views per day</h3>
              <DailyChart days={detail.days.map((d) => ({ ...d, ai: 0 }))} />
            </div>
            <div className={card}>
              <h3 className="text-sm font-medium">How far people read</h3>
              <p className="mt-1 mb-4 text-xs text-dim">Share of readers who reached each point of the article ({detail.engaged} measured visits).</p>
              <ul className="space-y-3">
                {detail.depth.map((d) => (
                  <li key={d.at}>
                    <div className="flex justify-between text-xs">
                      <span>{d.at === 100 ? "The end" : `${d.at}% of the post`}</span>
                      <span className="font-mono text-dim">{d.pct}%</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink-3">
                      <div className="h-full rounded-full bg-gradient-to-r from-volt to-volt/60" style={{ width: `${Math.max(d.pct, 1)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className={card}>
              <h3 className="mb-3 text-sm font-medium">When people read (Dhaka)</h3>
              <Hours hours={detail.hours} />
            </div>
            <List title="Where readers came from" rows={detail.sources.map((s) => ({ label: SOURCE[s.source] ?? s.source, n: s.visits, hi: s.source === "ai" }))} />
            <List
              title="Top referrers"
              rows={detail.referrers.map((r) => ({ label: r.host, n: r.visits }))}
              empty="No referring websites yet (direct visits and searches without a referrer don't show here)."
            />
            <div className="space-y-4">
              <List title="Countries" rows={detail.countries.map((c) => ({ label: `${flag(c.code)} ${c.code || "Unknown"}`, n: c.visits }))} />
              <List title="Devices" rows={detail.devices.map((d) => ({ label: DEVICE[d.device] ?? d.device, n: d.visits }))} />
            </div>
          </div>

          <div className={card}>
            <h3 className="mb-3 text-sm font-medium">Recent visits</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs text-dim">
                  <tr>
                    <th className="pb-2 font-medium">When</th>
                    <th className="pb-2 font-medium">From</th>
                    <th className="pb-2 font-medium">Where</th>
                    <th className="pb-2 font-medium">Device</th>
                    <th className="pb-2 font-medium">Time on page</th>
                    <th className="pb-2 font-medium">Scrolled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {detail.recent.map((v, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-3 whitespace-nowrap" title={fmt(v.at)}>
                        {ago(v.at, now)}
                      </td>
                      <td className="py-2 pr-3">{v.referrer || SOURCE[v.source] || v.source}</td>
                      <td className="py-2 pr-3">
                        {flag(v.country)} {v.country || "—"}
                      </td>
                      <td className="py-2 pr-3 capitalize">{v.device}</td>
                      <td className="py-2 pr-3 tabular-nums">{v.ms ? fmtDuration(v.ms) : <span className="text-dim">left fast / not measured</span>}</td>
                      <td className="py-2 tabular-nums">{v.ms ? `${v.scroll}%` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Kpi({ icon: Icon, label, value, sub }: { icon: typeof Eye; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-line bg-ink-2 p-4">
      <div className="flex items-center justify-between text-xs text-dim">
        {label} <Icon className="size-3.5" />
      </div>
      <p className="mt-2 text-2xl font-medium tracking-tight tabular-nums">{value}</p>
      <p className="mt-0.5 truncate text-[11px] text-dim">{sub}</p>
    </div>
  );
}

function List({ title, rows, empty = "No data yet." }: { title: string; rows: { label: string; n: number; hi?: boolean }[]; empty?: string }) {
  const total = rows.reduce((s, r) => s + r.n, 0) || 1;
  return (
    <div className="rounded-xl border border-line bg-ink-2 p-5">
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      {rows.length ? (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.label}>
              <div className="flex justify-between gap-3 text-xs">
                <span className={`truncate ${r.hi ? "text-volt" : ""}`}>{r.label}</span>
                <span className="font-mono text-dim">{r.n}</span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-3">
                <div className={`h-full rounded-full ${r.hi ? "bg-volt" : "bg-iris/70"}`} style={{ width: `${Math.max((r.n / total) * 100, 3)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-dim">{empty}</p>
      )}
    </div>
  );
}

function Hours({ hours }: { hours: number[] }) {
  const max = Math.max(...hours, 1);
  const peak = hours.indexOf(Math.max(...hours));
  const label = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
  return (
    <>
      <div className="flex h-24 items-end gap-[3px]" role="img" aria-label={`Most visits around ${label(peak)}`}>
        {hours.map((v, h) => (
          <div key={h} title={`${label(h)}: ${v} view${v === 1 ? "" : "s"}`} className="flex-1 rounded-t-sm bg-iris/60 hover:bg-volt" style={{ height: `${Math.max((v / max) * 100, v ? 6 : 2)}%` }} />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[10px] text-dim">
        <span>12am</span>
        <span>6am</span>
        <span>12pm</span>
        <span>6pm</span>
        <span>11pm</span>
      </div>
      {hours.some((v) => v) && <p className="mt-3 text-xs text-dim">Busiest around <span className="text-paper">{label(peak)}</span></p>}
    </>
  );
}
