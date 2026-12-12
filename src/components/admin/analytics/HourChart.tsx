"use client";
import { useState } from "react";

const clock = (h: number) => `${h % 12 || 12} ${h < 12 || h === 24 ? "am" : "pm"}`;

/** Views per hour for one day. Hours that haven't happened yet stay empty. */
export default function HourChart({ hours, now }: { hours: { views: number; visitors: number }[]; now: number }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(4, ...hours.map((h) => h.views));
  const shown = active ?? now;
  const cur = hours[shown];
  const move = (e: React.KeyboardEvent) => {
    const next = { ArrowLeft: shown - 1, ArrowRight: shown + 1, Home: 0, End: now }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setActive(Math.min(now, Math.max(0, next)));
  };
  return (
    <div>
      <p aria-live="polite" className="mb-4 text-sm text-dim tabular-nums">
        {clock(shown)} to {clock(shown + 1)}: <span className="text-paper">{cur.views}</span> view{cur.views === 1 ? "" : "s"},{" "}
        <span className="text-paper">{cur.visitors}</span> visitor{cur.visitors === 1 ? "" : "s"}
      </p>
      <div
        tabIndex={0}
        role="group"
        aria-label="Views per hour. Use the left and right arrow keys to read each hour."
        onKeyDown={move}
        onBlur={() => setActive(null)}
        onMouseLeave={() => setActive(null)}
        className="relative flex h-44 border-b border-line outline-offset-4"
      >
        {[1, 0.5].map((at) => (
          <span key={at} aria-hidden className="absolute inset-x-0 border-t border-line text-[11px] leading-4 text-dim tabular-nums" style={{ top: `${(1 - at) * 100}%` }}>
            {Math.round(max * at)}
          </span>
        ))}
        {hours.map((h, i) => (
          <div key={i} onMouseEnter={() => i <= now && setActive(i)} className={`relative flex h-full flex-1 items-end justify-center px-px ${shown === i ? "bg-paper/[0.04]" : ""}`}>
            <div className={`w-full max-w-7 rounded-t-[3px] ${shown === i ? "bg-volt" : "bg-volt/70"}`} style={{ height: h.views ? `max(2px, ${(h.views / max) * 100}%)` : 0 }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1.5 flex text-[11px] text-dim">
        {hours.map((_, i) => (
          <span key={i} className="flex-1 overflow-visible text-center whitespace-nowrap">
            {i % 6 === 0 || i === 23 ? <span className={i === 23 ? "max-sm:hidden" : ""}>{clock(i)}</span> : null}
          </span>
        ))}
      </div>
    </div>
  );
}
