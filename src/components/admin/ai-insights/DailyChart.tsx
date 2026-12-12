"use client";
import { useEffect, useRef, useState } from "react";

export type DayPoint = { day: string; label: string; total: number; unanswered: number };

const H = 190;
const PAD = { top: 12, right: 4, bottom: 22, left: 30 };

/** 1, 2, 5 × 10ⁿ ≥ v — keeps gridline labels round. */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

/** Bar with rounded top corners and a square base (anchored to the baseline). */
function bar(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0 || w <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(720);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Questions per day, stacked: answered (volt) + couldn't answer (iris). */
export default function DailyChart({ days }: { days: DayPoint[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...days.map((d) => d.total)));
  const plotW = w - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, days.length);
  const gap = slot > 6 ? 2 : 1;
  const bw = Math.max(1, slot - gap);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const tickEvery = Math.ceil(days.length / Math.max(2, Math.floor(plotW / 70)));
  const h = hover !== null ? days[hover] : null;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-dim">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-volt" /> Answered
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-iris" /> Couldn&apos;t answer
        </span>
        <span className="ml-auto min-h-4 font-mono text-[11px] text-paper" aria-live="polite">
          {h ? `${h.label} · ${h.total} question${h.total === 1 ? "" : "s"}${h.unanswered ? ` · ${h.unanswered} unanswered` : ""}` : ""}
        </span>
      </div>
      <div ref={ref} className="relative w-full">
        <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label="Questions per day" className="block overflow-visible">
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray={v ? "2 4" : undefined} />
              <text x={PAD.left - 8} y={y(v) + 3} textAnchor="end" className="fill-dim text-[11px] tabular-nums">
                {v}
              </text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = PAD.left + i * slot + gap / 2;
            const answered = d.total - d.unanswered;
            const aTop = y(answered);
            const uTop = y(d.total);
            const sep = answered > 0 && d.unanswered > 0 ? Math.min(2, (y(0) - uTop) / 4) : 0;
            const faded = hover !== null && hover !== i;
            return (
              <g key={d.day} opacity={faded ? 0.45 : 1} className="transition-opacity">
                {answered > 0 && <path d={bar(x, aTop, bw, y(0) - aTop, d.unanswered ? 0 : 4)} fill="var(--volt)" />}
                {d.unanswered > 0 && <path d={bar(x, uTop, bw, aTop - uTop - sep, 4)} fill="var(--iris)" />}
                {i % tickEvery === 0 && (
                  <text x={x + bw / 2} y={H - 6} textAnchor="middle" className="fill-dim text-[11px] tabular-nums">
                    {d.label.replace(/^\w+,?\s*/, "")}
                  </text>
                )}
                {/* Hit target: the whole column, wider than the bar. */}
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>
      <table className="sr-only">
        <caption>Questions per day</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>Questions</th>
            <th>Couldn&apos;t answer</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{d.label}</td>
              <td>{d.total}</td>
              <td>{d.unanswered}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
