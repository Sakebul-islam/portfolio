import Link from "next/link";
import type { AnalyticsReport, Device, Source, Visit } from "@/lib/features/analytics";
import { deviceName } from "@/lib/user-agent";
import type { VisitRow } from "./VisitTable";

/** Pieces shared by Analytics (a range of days) and Today (the current day only). */

const SOURCES: Record<Source, string> = {
  ai: "AI assistants",
  search: "Search engines",
  social: "Social media",
  dev: "Developer sites",
  email: "Email",
  referral: "Other websites",
  direct: "Direct",
};
const DEVICES: Record<Device, string> = { desktop: "Desktop", mobile: "Mobile", tablet: "Tablet" };

export const sourceLabel = (s: string) => SOURCES[s as Source] ?? s;
export const deviceLabel = (d: string) => DEVICES[d as Device] ?? d;

export const fmt = (n: number) =>
  n >= 10_000 ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n) : n.toLocaleString("en-US");
export const share = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

const regions = new Intl.DisplayNames(["en"], { type: "region" });
export function countryName(code: string) {
  if (!code) return "Unknown";
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

const tongues = new Intl.DisplayNames(["en"], { type: "language" });
/** "en-GB" as "British English" */
function languageName(code: string) {
  if (!code) return "";
  try {
    return tongues.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Time someone kept a page open: "45s", "2m 5s", or "" when it wasn't measured. */
export function stayed(ms: number) {
  const s = Math.round(ms / 1000);
  return s < 1 ? "" : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** One recorded view as a row of the visit table. `time` is already formatted. */
export function visitRow(v: Visit, time: string): VisitRow {
  return {
    id: v.id,
    time,
    page: v.title ?? v.path,
    ip: v.ip,
    place: v.city ? `${v.city}, ${countryName(v.country)}` : countryName(v.country),
    device: deviceName(v.browser, v.os) || deviceLabel(v.device),
    from: v.referrer || sourceLabel(v.source),
    stayed: stayed(v.ms),
    more: [
      ["Address", v.path],
      ["Region", v.region],
      ["Device type", deviceLabel(v.device)],
      ["Screen", v.screen.replace("x", " by ")],
      ["Language", languageName(v.language)],
      ["Scrolled", v.ms ? `${v.scroll}%` : ""],
      ["Source", sourceLabel(v.source)],
      ["Campaign", v.campaign],
    ],
  };
}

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

/** Only a plain site path is clickable: "/\\evil.com" or "//evil.com" would open another site. */
export const safePath = (path: string) => (/^\/(?![/\\])[^\s\\]*$/.test(path) ? path : "/");

export function Change({ cur, prev, children }: { cur: number; prev: number; children: React.ReactNode }) {
  if (prev <= 0) return <>{cur > 0 ? "None in the" : "No visits in either"} {cur > 0 ? children : "period"}</>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  return (
    <>
      <span className={pct > 0 ? "text-ok" : pct < 0 ? "text-red-300" : ""}>
        {pct > 0 ? "+" : ""}
        {pct}%
      </span>{" "}
      from the {children}
    </>
  );
}

export function Panel({ title, hint, className = "", children }: { title: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-line bg-ink-2 p-5 ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium">{title}</h2>
        {hint && <span className="text-xs text-dim">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Row({ label, value, pct, note }: { label: string; value: number; pct: number; note?: string }) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate" title={label}>
          {label}
        </span>
        <span className="shrink-0 tabular-nums">
          {fmt(value)}
          {note && <span className="ml-2 inline-block min-w-8 text-right text-xs text-dim">{note}</span>}
        </span>
      </div>
      <Meter pct={pct} />
    </li>
  );
}

function Meter({ pct }: { pct: number }) {
  return (
    <div aria-hidden className="mt-1.5 h-[3px] bg-ink-3">
      <div className="h-full bg-paper/35" style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} />
    </div>
  );
}

const None = ({ children }: { children?: React.ReactNode }) => <p className="text-sm text-dim">{children ?? "Nothing yet."}</p>;

type Data = Pick<
  AnalyticsReport,
  "current" | "pages" | "sources" | "referrers" | "ai" | "countries" | "devices" | "cities" | "browsers" | "systems" | "languages"
>;

/** Visitors per value, for details that older visits don't have. */
function Details({ title, rows }: { title: string; rows: { label: string; visitors: number }[] }) {
  return (
    <Panel title={title} hint="visitors">
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((r) => (
            <Row key={r.label} label={r.label} value={r.visitors} pct={share(r.visitors, rows[0].visitors)} />
          ))}
        </ul>
      ) : (
        <None>Not recorded for these visits.</None>
      )}
    </Panel>
  );
}

/** Pages, sources, places and devices for one period. */
export function Breakdown({ data }: { data: Data }) {
  const c = data.current;
  // Every visitor has exactly one entry source, so this is the number of distinct visitors.
  const people = data.sources.reduce((s, r) => s + r.visitors, 0);
  const ai = new Map<string, number>();
  for (const r of data.ai) ai.set(aiName(r.host), (ai.get(aiName(r.host)) ?? 0) + r.visits);
  const aiRows = [...ai.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-line bg-ink-2 p-5 lg:col-span-2">
          <div className="mb-3 flex items-baseline gap-4 text-xs text-dim">
            <h2 className="flex-1 text-sm font-medium text-paper">Top pages</h2>
            <span className="w-14 text-right">Views</span>
            <span className="w-14 text-right">Visitors</span>
          </div>
          {data.pages.length ? (
            <ul className="divide-y divide-line">
              {data.pages.map((r) => (
                <li key={r.path} className="flex items-center gap-4 py-2 text-sm tabular-nums">
                  <Link href={safePath(r.path)} prefetch={false} target="_blank" className="min-w-0 flex-1 hover:underline hover:underline-offset-4">
                    <span className="block truncate">{r.title ?? r.path}</span>
                    {r.title && <span className="block truncate text-xs text-dim">{r.path}</span>}
                  </Link>
                  <span className="w-14 text-right">{fmt(r.views)}</span>
                  <span className="w-14 text-right text-dim">{fmt(r.visitors)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <None />
          )}
        </section>

        <Panel title="Where visitors came from" hint="visitors">
          {data.sources.length ? (
            <ul className="space-y-3">
              {data.sources.map((r) => (
                <Row key={r.source} label={sourceLabel(r.source)} value={r.visitors} pct={share(r.visitors, people)} note={`${share(r.visitors, people)}%`} />
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <Panel title="Referring sites" hint="visits">
          {data.referrers.length ? (
            <ul className="space-y-3">
              {data.referrers.map((r) => (
                <Row key={r.host} label={r.host} value={r.visits} pct={share(r.visits, data.referrers[0].visits)} />
              ))}
            </ul>
          ) : (
            <None>None. Every visit was direct.</None>
          )}
        </Panel>
        <Panel title="AI assistants" hint="visits">
          {aiRows.length ? (
            <ul className="space-y-3">
              {aiRows.map(([name, visits]) => (
                <Row key={name} label={name} value={visits} pct={share(visits, aiRows[0][1])} note={`${share(visits, c.ai)}%`} />
              ))}
            </ul>
          ) : (
            <None>No one has come from ChatGPT, Perplexity, Claude or Gemini.</None>
          )}
        </Panel>
        <Panel title="Countries" hint="visitors">
          {data.countries.length ? (
            <ul className="space-y-3">
              {data.countries.map((r) => (
                <Row key={r.code || "unknown"} label={countryName(r.code)} value={r.visitors} pct={share(r.visitors, people)} note={`${share(r.visitors, people)}%`} />
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Panel>
        <Panel title="Devices" hint="visitors">
          {data.devices.length ? (
            <ul className="space-y-3">
              {data.devices.map((r) => (
                <Row key={r.device} label={deviceLabel(r.device)} value={r.visitors} pct={share(r.visitors, people)} note={`${share(r.visitors, people)}%`} />
              ))}
            </ul>
          ) : (
            <None />
          )}
        </Panel>
        <Details title="Cities" rows={data.cities.map((r) => ({ label: `${r.city}, ${countryName(r.country)}`, visitors: r.visitors }))} />
        <Details title="Browsers" rows={data.browsers.map((r) => ({ label: r.name, visitors: r.visitors }))} />
        <Details title="Operating systems" rows={data.systems.map((r) => ({ label: r.name, visitors: r.visitors }))} />
        <Details title="Languages" rows={data.languages.map((r) => ({ label: languageName(r.code), visitors: r.visitors }))} />
      </div>
    </>
  );
}
