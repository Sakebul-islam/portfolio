"use client";
import { useEffect, useRef, useState } from "react";

export type ChartPoint = {
  t: number;
  when: string;
  /** Average response of the pages that answered (ms). */
  ms: number;
  state: "ok" | "partial" | "down";
  items: { target: string; ok: boolean; status: number; ms: number }[];
};

const H = 200;
const PAD = { top: 12, right: 6, bottom: 22, left: 44 };
const COLOR = { ok: "var(--volt)", partial: "#fbbf24", down: "#f87171" } as const; // volt · amber-400 · red-400
const LABEL = { ok: "All pages OK", partial: "Some pages failing", down: "Down — every page failed" } as const;

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}
const msText = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 10_000 ? 0 : 1)} s` : `${Math.round(ms)} ms`);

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
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Response time of every check in the last 24 h; failed checks are full-height red/amber bars. */
export default function ResponseChart({ points, start, end }: { points: ChartPoint[]; start: number; end: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const plotW = w - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(500, ...points.filter((p) => p.state !== "down").map((p) => p.ms)));
  const x = (t: number) => PAD.left + ((t - start) / (end - start)) * plotW;
  const y = (ms: number) => PAD.top + plotH - (Math.min(ms, max) / max) * plotH;
  const bw = Math.max(1, plotW / 288 - (plotW / 288 > 4 ? 1.5 : 0.5)); // one slot per 5-minute check
  const h = hover !== null ? points[hover] : null;

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    if (!points.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const t = start + ((e.clientX - box.left) / box.width) * (end - start);
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(points[i].t - t) < Math.abs(points[best].t - t)) best = i;
    setHover(Math.abs(x(points[best].t) - x(t)) < 24 ? best : null);
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-dim">
        {(["ok", "partial", "down"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: COLOR[s] }} /> {s === "ok" ? "OK" : s === "partial" ? "Partial" : "Down"}
          </span>
        ))}
      </div>
      <div ref={ref} className="relative w-full">
        <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label="Response time of each check in the last 24 hours" className="block">
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray={v ? "2 4" : undefined} />
              <text x={PAD.left - 8} y={y(v) + 3} textAnchor="end" className="fill-dim font-mono text-[10px]">
                {msText(v)}
              </text>
            </g>
          ))}
          {[24, 18, 12, 6, 0].map((hAgo) => (
            <text
              key={hAgo}
              x={x(end - hAgo * 3_600_000)}
              y={H - 6}
              textAnchor={hAgo === 24 ? "start" : hAgo === 0 ? "end" : "middle"}
              className="fill-dim font-mono text-[10px]"
            >
              {hAgo ? `${hAgo} h ago` : "now"}
            </text>
          ))}
          {points.map((p, i) => {
            const top = p.state === "down" ? PAD.top : y(p.ms);
            return (
              <path
                key={p.t}
                d={bar(x(p.t) - bw / 2, top, bw, y(0) - top, bw > 3 ? 2 : 0)}
                fill={COLOR[p.state]}
                opacity={hover === null || hover === i ? 1 : 0.4}
              />
            );
          })}
          {h && <line x1={x(h.t)} x2={x(h.t)} y1={PAD.top} y2={y(0)} stroke="var(--paper)" strokeOpacity={0.35} strokeDasharray="3 3" />}
          <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
        </svg>
        {h && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-56 rounded-lg border border-line bg-ink/95 p-3 text-xs shadow-xl backdrop-blur"
            style={{ left: Math.min(Math.max(0, x(h.t) - 112), w - 224) }}
          >
            <p className="text-paper">{h.when}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-dim">
              <span className="size-2 rounded-full" style={{ background: COLOR[h.state] }} /> {LABEL[h.state]}
            </p>
            <ul className="mt-2 space-y-0.5 font-mono">
              {h.items.map((it) => (
                <li key={it.target} className="flex justify-between gap-3">
                  <span className="truncate">{it.target}</span>
                  <span className={it.ok ? "text-paper" : "text-red-300"}>{it.ok ? msText(it.ms) : it.status ? `HTTP ${it.status}` : "no response"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
