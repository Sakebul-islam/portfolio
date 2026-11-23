import { connection } from "next/server";
import Link from "next/link";
import {
  Activity,
  ChartColumn,
  Code,
  Eye,
  FileText,
  Globe,
  Link2,
  Mail,
  Minus,
  Monitor,
  MousePointerClick,
  Search,
  Share2,
  Smartphone,
  Sparkles,
  Tablet,
  TrendingDown,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { db } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import DailyChart from "@/components/admin/analytics/DailyChart";
import ExcludeDevice from "@/components/admin/analytics/ExcludeDevice";
import OwnerNetworks from "@/components/admin/analytics/OwnerNetworks";
import { ownerNetworkStatus } from "@/lib/features/owner-network";
import { clientInfo } from "@/lib/security";
import { RANGES, RETENTION_DAYS, getAnalytics, type AnalyticsReport, type Device, type Range, type Source } from "@/lib/features/analytics";

// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

const SOURCES: Record<Source, { label: string; icon: LucideIcon }> = {
  ai: { label: "AI assistants", icon: Sparkles },
  search: { label: "Search engines", icon: Search },
  social: { label: "Social media", icon: Share2 },
  dev: { label: "Developer sites", icon: Code },
  email: { label: "Email", icon: Mail },
  referral: { label: "Other websites", icon: Link2 },
  direct: { label: "Direct / bookmarks", icon: MousePointerClick },
};
const DEVICES: Record<Device, { label: string; icon: LucideIcon }> = {
  desktop: { label: "Desktop", icon: Monitor },
  mobile: { label: "Mobile", icon: Smartphone },
  tablet: { label: "Tablet", icon: Tablet },
};

const fmt = (n: number) =>
  n >= 10_000 ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n) : n.toLocaleString("en-US");
const share = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

const regions = new Intl.DisplayNames(["en"], { type: "region" });
function countryName(code: string) {
  if (!code) return "Unknown";
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}
const flag = (code: string) => (code ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "🌐");

function aiName(host: string) {
  if (/chatgpt|openai/.test(host)) return "ChatGPT";
  for (const [needle, name] of [
    ["perplexity", "Perplexity"],
    ["claude", "Claude"],
    ["gemini", "Gemini"],
    ["copilot", "Copilot"],
    ["deepseek", "DeepSeek"],
    ["phind", "Phind"],
    ["meta.ai", "Meta AI"],
  ]) {
    if (host.includes(needle)) return name;
  }
  if (host === "you.com") return "You.com";
  return host || "Unknown";
}

function parseRange(v: string | string[] | undefined): Range {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return (RANGES as readonly number[]).includes(n) ? (n as Range) : 30;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  await connection(); // live data
  await requireAdmin();
  const range = parseRange((await searchParams).range);
  if (!db) return (<><PageHead title="Analytics" /><NoDb /></>);

  let data: AnalyticsReport | null = null;
  let error = "";
  try {
    data = await getAnalytics(range);
  } catch (err) {
    error = (err as Error).message;
  }
  const { ip } = await clientInfo();
  const network = await ownerNetworkStatus(ip).catch(() => null);

  return (
    <>
      <PageHead title="Analytics">
        <ExcludeDevice />
      </PageHead>
      <p className="-mt-4 mb-6 max-w-3xl text-sm text-dim">
        Privacy-friendly stats: no cookies, no IP addresses stored — visitors are anonymous ids that reset every day. Days are in Dhaka time;
        data is kept for {RETENTION_DAYS} days.
      </p>
      {network && <OwnerNetworks {...network} />}

      <nav aria-label="Date range" className="mb-6 inline-flex rounded-lg border border-line bg-ink-2 p-1 text-sm">
        {RANGES.map((r) => (
          <Link
            key={r}
            href={`/admin/analytics?range=${r}`}
            aria-current={r === range ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 transition ${r === range ? "bg-volt font-medium text-ink" : "text-dim hover:text-paper"}`}
          >
            Last {r} days
          </Link>
        ))}
      </nav>

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-400/5 p-5 text-sm">
          <p className="font-medium text-red-300">Couldn&apos;t load analytics</p>
          <p className="mt-1 font-mono text-xs text-dim">{error}</p>
        </div>
      ) : !data?.hasData ? (
        <Empty />
      ) : (
        <Report data={data} />
      )}
    </>
  );
}

function Empty() {
  return (
    <div className="rounded-xl border border-dashed border-line bg-ink-2 px-6 py-14 text-center">
      <ChartColumn className="mx-auto size-8 text-dim" />
      <p className="mt-4 font-medium">No visits recorded yet</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-dim">Data appears after the site gets traffic. Bots and the admin are never counted.</p>
    </div>
  );
}

function Report({ data }: { data: AnalyticsReport }) {
  const { range, current: c, previous: p } = data;
  // Every visitor has exactly one entry source, so this is the number of distinct visitors in the range.
  const people = data.sources.reduce((s, r) => s + r.visitors, 0);
  const avg = c.views / range;
  const prevAvg = p.views / range;

  const ai = new Map<string, number>();
  for (const r of data.ai) ai.set(aiName(r.host), (ai.get(aiName(r.host)) ?? 0) + r.visits);
  const aiRows = [...ai.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Eye} label="Page views" value={fmt(c.views)} cur={c.views} prev={p.views} range={range} />
        <Kpi icon={Users} label="Unique visitors" value={fmt(c.visitors)} cur={c.visitors} prev={p.visitors} range={range} />
        <Kpi icon={Activity} label="Avg. views / day" value={avg < 10 ? avg.toFixed(1) : fmt(Math.round(avg))} cur={avg} prev={prevAvg} range={range} />
        <Kpi icon={Sparkles} label="From AI assistants" value={fmt(c.ai)} cur={c.ai} prev={p.ai} range={range} highlight />
      </div>

      <section className="mt-6 rounded-xl border border-line bg-ink-2 p-5">
        <h2 className="mb-1 text-sm font-medium">Daily traffic</h2>
        <p className="mb-4 text-xs text-dim">Hover or use the arrow keys for each day&apos;s numbers.</p>
        <DailyChart days={data.days} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Top pages" icon={FileText} hint="views · visitors" className="lg:col-span-2">
          {data.pages.length ? (
            <ul className="space-y-3">
              {data.pages.map((r) => (
                <li key={r.path}>
                  <div className="flex items-center justify-between gap-4 text-sm">
                    {/* Only a plain site path is clickable — "/\\evil.com" or "//evil.com" would open another site. */}
                    <Link href={/^\/(?![/\\])[^\s\\]*$/.test(r.path) ? r.path : "/"} target="_blank" className="min-w-0 hover:text-volt">
                      <span className="block truncate">{r.title ?? r.path}</span>
                      {r.title && <span className="block truncate font-mono text-[11px] text-dim">{r.path}</span>}
                    </Link>
                    <span className="flex shrink-0 gap-4 font-mono text-xs tabular-nums">
                      <span className="w-12 text-right">{fmt(r.views)}</span>
                      <span className="w-12 text-right text-dim">{fmt(r.visitors)}</span>
                    </span>
                  </div>
                  <Meter pct={share(r.views, c.views)} />
                </li>
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Panel>

        <Panel title="AI assistants" icon={Sparkles} hint={`${fmt(c.ai)} visit${c.ai === 1 ? "" : "s"}`} className="border-iris/30">
          {aiRows.length ? (
            <ul className="space-y-3">
              {aiRows.map(([name, visits]) => (
                <Row key={name} label={name} value={visits} pct={share(visits, aiRows[0][1])} note={`${share(visits, c.ai)}%`} accent />
              ))}
            </ul>
          ) : (
            <p className="text-sm leading-relaxed text-dim">
              No visits from ChatGPT, Perplexity, Claude or Gemini in this period yet. They show up here as soon as an AI answer links to your
              site.
            </p>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <Panel title="Sources" icon={Share2} hint="visitors">
          {data.sources.length ? (
            <ul className="space-y-3">
              {data.sources.map((r) => {
                const meta = SOURCES[r.source] ?? { label: r.source, icon: Link2 };
                return (
                  <Row
                    key={r.source}
                    icon={meta.icon}
                    label={meta.label}
                    value={r.visitors}
                    pct={share(r.visitors, people)}
                    note={`${share(r.visitors, people)}%`}
                    accent={r.source === "ai"}
                  />
                );
              })}
            </ul>
          ) : (
            <None />
          )}
        </Panel>

        <Panel title="Top referrers" icon={Link2} hint="visits">
          {data.referrers.length ? (
            <ul className="space-y-3">
              {data.referrers.map((r) => (
                <Row
                  key={r.host}
                  label={r.host}
                  mono
                  value={r.visits}
                  pct={share(r.visits, data.referrers[0].visits)}
                  note={SOURCES[r.source as Source]?.label ?? r.source}
                  accent={r.source === "ai"}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-dim">No referring sites yet — every visit so far was direct.</p>
          )}
        </Panel>

        <Panel title="Countries" icon={Globe} hint="visitors">
          {data.countries.length ? (
            <ul className="space-y-3">
              {data.countries.map((r) => (
                <Row
                  key={r.code || "unknown"}
                  label={
                    <>
                      <span aria-hidden className="text-base leading-none">
                        {flag(r.code)}
                      </span>
                      <span className="truncate">{countryName(r.code)}</span>
                    </>
                  }
                  value={r.visitors}
                  pct={share(r.visitors, people)}
                  note={`${share(r.visitors, people)}%`}
                />
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Panel>

        <Panel title="Devices" icon={Monitor} hint="visitors">
          {data.devices.length ? (
            <ul className="space-y-3">
              {data.devices.map((r) => {
                const meta = DEVICES[r.device] ?? { label: r.device, icon: Monitor };
                return <Row key={r.device} icon={meta.icon} label={meta.label} value={r.visitors} pct={share(r.visitors, people)} note={`${share(r.visitors, people)}%`} />;
              })}
            </ul>
          ) : (
            <None />
          )}
        </Panel>
      </div>
    </>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  cur,
  prev,
  range,
  highlight,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  cur: number;
  prev: number;
  range: number;
  highlight?: boolean;
}) {
  const change = prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
  const Trend = change === null || change === 0 ? Minus : change > 0 ? TrendingUp : TrendingDown;
  const tone = change === null || change === 0 ? "text-dim" : change > 0 ? "text-volt" : "text-red-300";
  return (
    <div className={`rounded-xl border p-5 ${highlight ? "border-iris/40 bg-iris/[0.06]" : "border-line bg-ink-2"}`}>
      <div className="flex items-center justify-between text-dim">
        <span className="text-sm">{label}</span>
        <Icon className={`size-4 ${highlight ? "text-iris" : ""}`} />
      </div>
      <p className="mt-4 text-4xl font-medium tracking-tight">{value}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs">
        {change === null ? (
          <span className="text-dim">{cur > 0 ? "New" : "No data"} vs previous {range} days</span>
        ) : (
          <>
            <span className={`inline-flex items-center gap-1 font-medium ${tone}`}>
              <Trend className="size-3.5" />
              {change > 0 ? "+" : ""}
              {change}%
            </span>
            <span className="text-dim">vs previous {range} days</span>
          </>
        )}
      </p>
      {highlight && <p className="mt-2 text-xs text-dim">ChatGPT, Perplexity, Claude, Gemini, Copilot…</p>}
    </div>
  );
}

function Panel({ title, icon: Icon, hint, className = "", children }: { title: string; icon: LucideIcon; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-line bg-ink-2 p-5 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Icon className="size-4 text-dim" /> {title}
        </h2>
        {hint && <span className="text-xs text-dim">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Row({
  label,
  icon: Icon,
  value,
  pct,
  note,
  accent,
  mono,
}: {
  label: React.ReactNode;
  icon?: LucideIcon;
  value: number;
  pct: number;
  note?: string;
  accent?: boolean;
  mono?: boolean;
}) {
  return (
    <li>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className={`flex min-w-0 items-center gap-2 ${mono ? "font-mono text-xs" : ""}`}>
          {Icon && <Icon className="size-4 shrink-0 text-dim" />}
          {typeof label === "string" ? <span className="truncate">{label}</span> : label}
        </span>
        <span className="shrink-0 font-mono text-xs tabular-nums">
          {fmt(value)}
          {note && <span className="ml-1.5 text-dim">{note}</span>}
        </span>
      </div>
      <Meter pct={pct} accent={accent} />
    </li>
  );
}

function Meter({ pct, accent }: { pct: number; accent?: boolean }) {
  return (
    <div className="mt-1.5 h-1 rounded-full bg-ink-3">
      <div className={`h-1 rounded-full ${accent ? "bg-iris" : "bg-volt/70"}`} style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} />
    </div>
  );
}

const None = () => <p className="text-sm text-dim">No data in this period.</p>;
