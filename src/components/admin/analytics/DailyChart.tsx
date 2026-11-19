"use client";
import { useState } from "react";

export type ChartDay = { date: string; views: number; visitors: number; ai: number };

/** "2026-11-19" is already a Dhaka calendar day — format it as-is (UTC, so it never shifts). */
const fmtDay = (date: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

const fmtNum = (n: number) =>
  n >= 10_000 ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n) : n.toLocaleString("en-US");

/** Clean axis: 0 → top in ≤ 4 round steps. */
function scale(max: number) {
  if (max <= 4) return { top: 4, step: 1 };
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? 10 * mag;
  return { top: step * Math.ceil(max / step), step };
}

/** Daily views (columns) and unique visitors (line), with hover / keyboard read-outs and a table view. */
export default function DailyChart({ days }: { days: ChartDay[] }) {
  const [active, setActive] = useState<number | null>(null);
  const n = days.length;
  const { top, step } = scale(Math.max(0, ...days.map((d) => Math.max(d.views, d.visitors))));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const pct = (v: number) => (v / top) * 100;
  const labelEvery = n <= 7 ? 1 : n <= 31 ? 5 : 15;
  const short = n <= 7 ? ({ weekday: "short", day: "numeric" } as const) : ({ month: "short", day: "numeric" } as const);
  const points = days.map((d, i) => `${i + 0.5},${100 - pct(d.visitors)}`).join(" ");
  const cur = active === null ? null : days[active];
  const anchor = active === null ? "" : active < n * 0.2 ? "translate-x-0" : active > n * 0.8 ? "-translate-x-full" : "-translate-x-1/2";

  const move = (e: React.KeyboardEvent) => {
    const keys: Record<string, (a: number) => number> = {
      ArrowLeft: (a) => Math.max(0, a - 1),
      ArrowRight: (a) => Math.min(n - 1, a + 1),
      Home: () => 0,
      End: () => n - 1,
    };
    const fn = keys[e.key];
    if (!fn) return;
    e.preventDefault();
    setActive((a) => fn(a ?? n - 1));
  };

  return (
    <div>
      <div className="mb-4 flex items-center gap-4 text-xs text-dim">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px] bg-volt" /> Views
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-iris" /> Unique visitors
        </span>
      </div>

      <div className="flex">
        {/* y axis */}
        <div aria-hidden className="relative h-56 w-10 shrink-0 font-mono text-[10px] text-dim tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 translate-y-1/2" style={{ bottom: `${pct(t)}%` }}>
              {fmtNum(t)}
            </span>
          ))}
        </div>

        {/* plot */}
        <div
          tabIndex={0}
          role="group"
          aria-label="Daily views and unique visitors. Use the left and right arrow keys to read each day."
          className="relative h-56 flex-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-volt/60"
          onKeyDown={move}
          onFocus={() => setActive((a) => a ?? n - 1)}
          onBlur={() => setActive(null)}
          onMouseLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <div key={t} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${pct(t)}%` }} />
          ))}

          <div className="absolute inset-0 flex">
            {days.map((d, i) => (
              <div
                key={d.date}
                onMouseEnter={() => setActive(i)}
                className={`flex h-full flex-1 items-end justify-center px-px transition-colors ${active === i ? "bg-paper/[0.05]" : ""}`}
              >
                <div
                  className={`w-full max-w-6 rounded-t-[4px] transition-colors ${active === i ? "bg-volt" : "bg-volt/75"}`}
                  style={{ height: d.views ? `max(2px, ${pct(d.views)}%)` : 0 }}
                />
              </div>
            ))}
          </div>

          <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${n} 100`} preserveAspectRatio="none">
            <polyline points={points} fill="none" stroke="var(--iris)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>

          {cur && active !== null && (
            <>
              <span
                aria-hidden
                className="pointer-events-none absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-iris ring-2 ring-ink-2"
                style={{ left: `${((active + 0.5) / n) * 100}%`, bottom: `${pct(cur.visitors)}%` }}
              />
              <div
                className={`pointer-events-none absolute top-1 z-10 min-w-36 rounded-lg border border-line bg-ink-3 px-3 py-2 text-xs shadow-xl shadow-black/40 ${anchor}`}
                style={{ left: `${((active + (anchor === "translate-x-0" ? 0 : anchor === "-translate-x-full" ? 1 : 0.5)) / n) * 100}%` }}
              >
                <p className="mb-1.5 text-dim">{fmtDay(cur.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</p>
                <p className="flex items-center gap-2">
                  <span aria-hidden className="h-0.5 w-3 rounded-full bg-volt" />
                  <span className="font-medium text-paper tabular-nums">{cur.views.toLocaleString("en-US")}</span>
                  <span className="text-dim">views</span>
                </p>
                <p className="mt-0.5 flex items-center gap-2">
                  <span aria-hidden className="h-0.5 w-3 rounded-full bg-iris" />
                  <span className="font-medium text-paper tabular-nums">{cur.visitors.toLocaleString("en-US")}</span>
                  <span className="text-dim">visitors</span>
                </p>
                {cur.ai > 0 && <p className="mt-1.5 border-t border-line pt-1.5 text-dim">{cur.ai.toLocaleString("en-US")} from AI assistants</p>}
              </div>
            </>
          )}
          <p className="sr-only" aria-live="polite">
            {cur ? `${fmtDay(cur.date, { weekday: "long", month: "long", day: "numeric" })}: ${cur.views} views, ${cur.visitors} visitors` : ""}
          </p>
        </div>
      </div>

      {/* x axis */}
      <div aria-hidden className="ml-10 flex h-6 font-mono text-[10px] text-dim">
        {days.map((d, i) => (
          <div key={d.date} className="relative flex-1">
            {(n - 1 - i) % labelEvery === 0 && (
              <span className={`absolute top-1.5 whitespace-nowrap ${i === n - 1 && n > 7 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
                {i === n - 1 ? "Today" : fmtDay(d.date, short)}
              </span>
            )}
          </div>
        ))}
      </div>

      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-dim hover:text-paper">Show as table</summary>
        <div className="mt-3 max-h-72 overflow-y-auto rounded-lg border border-line">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-ink-3 text-dim">
              <tr>
                <th className="px-3 py-2 font-normal">Day</th>
                <th className="px-3 py-2 text-right font-normal">Views</th>
                <th className="px-3 py-2 text-right font-normal">Visitors</th>
                <th className="px-3 py-2 text-right font-normal">From AI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...days].reverse().map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5">{fmtDay(d.date, { weekday: "short", month: "short", day: "numeric" })}</td>
                  <td className="px-3 py-1.5 text-right">{d.views.toLocaleString("en-US")}</td>
                  <td className="px-3 py-1.5 text-right">{d.visitors.toLocaleString("en-US")}</td>
                  <td className="px-3 py-1.5 text-right">{d.ai.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
