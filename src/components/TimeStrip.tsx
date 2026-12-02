"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { profile } from "@/lib/data";

type Clock = {
  zone: string;
  city: string;
  offset: string; // e.g. "GMT+6", "GMT-4:30"
  offsetMin: number;
  h: number;
  m: number;
  s: number;
  time: string;
  ampm: string;
  date: string;
};

/** Time, date and GMT offset in any IANA time zone. */
function clockIn(zone: string): Clock {
  const d = new Date();
  const get = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: zone, ...o }).format(d);
  const [time, ampm] = get({ hour: "2-digit", minute: "2-digit", hour12: true }).split(" ");
  const offset = (get({ timeZoneName: "shortOffset" }).split(" ").pop() ?? "GMT").replace("UTC", "GMT");
  const om = offset.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const offsetMin = om ? (om[1] === "-" ? -1 : 1) * (Number(om[2]) * 60 + Number(om[3] ?? 0)) : 0;
  return {
    zone,
    city: zone.split("/").pop()!.replace(/_/g, " "),
    offset,
    offsetMin,
    h: Number(get({ hour: "numeric", hourCycle: "h23" })),
    m: Number(get({ minute: "numeric" })),
    s: Number(get({ second: "numeric" })),
    time,
    ampm,
    date: get({ weekday: "short", day: "2-digit", month: "short" }),
  };
}

/** The visitor's own time zone (from their browser), falling back to Dhaka. */
function visitorZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || profile.timeZone;
  } catch {
    return profile.timeZone;
  }
}

function MiniClock({ h, m, s }: { h: number; m: number; s: number }) {
  const hr = ((h % 12) + m / 60) * 30;
  const mn = (m + s / 60) * 6;
  const sc = s * 6;
  return (
    <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
      <circle cx="16" cy="16" r="15" fill="var(--ink)" stroke="var(--line)" strokeWidth="1" />
      {Array.from({ length: 12 }, (_, i) => (
        <line
          key={i}
          x1="16"
          y1="2.5"
          x2="16"
          y2={i % 3 === 0 ? 5.5 : 4.2}
          stroke="currentColor"
          strokeOpacity={i % 3 === 0 ? 0.7 : 0.3}
          strokeWidth="1"
          transform={`rotate(${i * 30} 16 16)`}
        />
      ))}
      <line x1="16" y1="16" x2="16" y2="9.5" stroke="var(--paper)" strokeWidth="2" strokeLinecap="round" transform={`rotate(${hr} 16 16)`} />
      <line x1="16" y1="16" x2="16" y2="6" stroke="var(--paper)" strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${mn} 16 16)`} />
      <line
        x1="16"
        y1="18.5"
        x2="16"
        y2="5"
        stroke="var(--volt-text)"
        strokeWidth="0.8"
        strokeLinecap="round"
        transform={`rotate(${sc} 16 16)`}
        style={{ transition: s === 0 ? "none" : "transform .25s cubic-bezier(.4,2.3,.6,1)" }}
      />
      <circle cx="16" cy="16" r="1.4" fill="var(--volt-text)" />
    </svg>
  );
}

/** Right-edge time tab: the visitor's own local time and location (from their browser's time zone). */
export default function TimeStrip() {
  const [mine, setMine] = useState<Clock | null>(null);

  useEffect(() => {
    const zone = visitorZone();
    const tick = () => {
      setMine(clockIn(zone));
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const [open, setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);

  // Close on Esc or a click anywhere else.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const label = mine ? `Your local time in ${mine.city}: ${mine.time} ${mine.ampm}` : "Your local time";

  return (
    <aside
      ref={root}
      aria-label={label}
      className="fixed right-0 bottom-44 z-40 flex items-stretch overflow-hidden rounded-l-md time-tab border border-r-0 border-line bg-gradient-to-br from-ink-3 via-ink-2 to-ink shadow-[0_18px_40px_-14px_rgba(0,0,0,.9)] sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2"
    >
      {/* lime accent edge + soft glow + dot texture */}
      <span aria-hidden className="absolute inset-y-0 left-0 z-10 w-[3px] bg-volt" />
      <span aria-hidden className="pointer-events-none absolute -top-8 -left-8 size-20 rounded-full bg-volt/20 blur-2xl" />
      <span aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-40" />

      {/* Tab: always visible — the visitor's clock */}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? "Hide local time" : label}
        title={open ? "Hide" : mine ? `Your time · ${mine.city}` : "Your local time"}
        className="group/tab relative flex cursor-pointer flex-col items-center justify-center gap-1.5 py-3 pr-2 pl-3 text-dim transition hover:bg-paper/[0.04] hover:text-paper"
      >
        {!open && (
          <ChevronRight
            aria-hidden
            className="absolute top-1.5 left-2 size-3 rotate-180 text-volt opacity-0 transition-all group-hover/tab:left-1 group-hover/tab:opacity-100"
          />
        )}
        {open ? (
          <ChevronRight className="size-5 text-volt" />
        ) : mine ? (
          <MiniClock h={mine.h} m={mine.m} s={mine.s} />
        ) : (
          <span className="size-7 rounded-full border border-line" />
        )}
        {!open && (
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-volt opacity-70" />
            <span className="relative inline-flex size-full rounded-full bg-volt" />
          </span>
        )}
      </button>

      {/* Card: slides out from the right edge */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="card"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: "auto", opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="relative overflow-hidden"
          >
            <div className="w-[9rem] border-l border-line py-3 pr-3.5 pl-3">
              {/* Visitor */}
              <div className="flex items-center gap-2 text-dim">
                {mine ? <MiniClock h={mine.h} m={mine.m} s={mine.s} /> : <span className="size-7 rounded-full border border-line" />}
                <div className="min-w-0 leading-none">
                  <p className="truncate font-mono text-[0.55rem] tracking-[0.16em] text-paper uppercase">{mine?.city ?? "…"}</p>
                  <p className="mt-1 font-mono text-[0.5rem] tracking-[0.12em] uppercase">
                    {mine?.offset ?? "GMT"} · your time
                  </p>
                </div>
              </div>

              <p className="mt-3 flex items-baseline gap-1 font-mono leading-none text-paper">
                <span className="text-xl font-medium tabular-nums tracking-tight">
                  {mine ? (
                    <>
                      {mine.time.split(":")[0]}
                      <span className={mine.s % 2 ? "opacity-30" : ""}>:</span>
                      {mine.time.split(":")[1]}
                    </>
                  ) : (
                    "--:--"
                  )}
                </span>
                <span className="text-[0.6rem] text-volt">{mine?.ampm}</span>
              </p>
              <p className="mt-1.5 font-mono text-[0.55rem] tracking-[0.1em] text-dim uppercase">{mine?.date ?? " "}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
