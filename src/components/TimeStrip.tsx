"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { profile } from "@/lib/data";

type Parts = { h: number; m: number; s: number; time: string; ampm: string; date: string };

function dhakaNow(): Parts {
  const d = new Date();
  const get = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { timeZone: profile.timeZone, ...o }).format(d);
  const h = Number(get({ hour: "numeric", hourCycle: "h23" }));
  const m = Number(get({ minute: "numeric" }));
  const s = Number(get({ second: "numeric" }));
  const [time, ampm] = get({ hour: "2-digit", minute: "2-digit", hour12: true }).split(" ");
  const date = get({ weekday: "short", day: "2-digit", month: "short" });
  return { h, m, s, time, ampm, date };
}

/** What Sakebul is probably doing at this hour in Dhaka. */
function status(h: number) {
  if (h >= 9 && h < 18) return { text: "At work", tone: "bg-volt" };
  if (h >= 18 && h < 24) return { text: "Online", tone: "bg-sky-300" };
  return { text: "Asleep", tone: "bg-iris" };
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
        stroke="var(--volt)"
        strokeWidth="0.8"
        strokeLinecap="round"
        transform={`rotate(${sc} 16 16)`}
        style={{ transition: s === 0 ? "none" : "transform .25s cubic-bezier(.4,2.3,.6,1)" }}
      />
      <circle cx="16" cy="16" r="1.4" fill="var(--volt)" />
    </svg>
  );
}

/** Local-time tab on the right edge: collapsed to a small clock by default, slides open on click. */
export default function TimeStrip() {
  const [now, setNow] = useState<Parts | null>(null);

  useEffect(() => {
    const tick = () => setNow(dhakaNow());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const st = now ? status(now.h) : null;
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

  return (
    <aside
      ref={root}
      aria-label={now ? `Local time in Dhaka: ${now.time} ${now.ampm}` : "Local time in Dhaka"}
      className="fixed right-0 bottom-44 z-40 flex items-stretch overflow-hidden rounded-l-md border border-r-0 border-white/10 bg-gradient-to-br from-[#1b1c17] via-ink-2 to-ink shadow-[0_18px_40px_-14px_rgba(0,0,0,.9)] sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2"
    >
      {/* lime accent edge + soft glow + dot texture */}
      <span aria-hidden className="absolute inset-y-0 left-0 z-10 w-[3px] bg-volt" />
      <span aria-hidden className="pointer-events-none absolute -top-8 -left-8 size-20 rounded-full bg-volt/20 blur-2xl" />
      <span aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-40" />

      {/* Tab: always visible */}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? "Hide local time" : "Show local time in Dhaka"}
        title={open ? "Hide" : "Local time in Dhaka"}
        className="group/tab relative flex cursor-pointer flex-col items-center justify-center gap-1.5 py-3 pr-2 pl-3 text-dim transition hover:bg-white/[0.04] hover:text-paper"
      >
        {/* little "pull" hint: the tab nudges left on hover */}
        {!open && (
          <ChevronRight
            aria-hidden
            className="absolute top-1.5 left-2 size-3 rotate-180 text-volt opacity-0 transition-all group-hover/tab:left-1 group-hover/tab:opacity-100"
          />
        )}
        {open ? (
          <ChevronRight className="size-5 text-volt" />
        ) : now ? (
          <MiniClock h={now.h} m={now.m} s={now.s} />
        ) : (
          <span className="size-7 rounded-full border border-line" />
        )}
        {!open && (
          <span className="relative flex size-1.5">
            <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-70 ${st?.tone ?? "bg-dim"}`} />
            <span className={`relative inline-flex size-full rounded-full ${st?.tone ?? "bg-dim"}`} />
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
            <div className="w-[8.5rem] border-l border-white/10 py-3 pr-3.5 pl-3">
              <div className="flex items-center gap-2 text-dim">
                {now ? <MiniClock h={now.h} m={now.m} s={now.s} /> : <span className="size-7 rounded-full border border-line" />}
                <div className="leading-none">
                  <p className="font-mono text-[0.55rem] tracking-[0.16em] text-paper uppercase">Dhaka</p>
                  <p className="mt-1 font-mono text-[0.5rem] tracking-[0.12em] uppercase">GMT+6</p>
                </div>
              </div>

              <p className="mt-3 flex items-baseline gap-1 font-mono leading-none text-paper">
                <span className="text-xl font-medium tabular-nums tracking-tight">
                  {now ? (
                    <>
                      {now.time.split(":")[0]}
                      <span className={now.s % 2 ? "opacity-30" : ""}>:</span>
                      {now.time.split(":")[1]}
                    </>
                  ) : (
                    "--:--"
                  )}
                </span>
                <span className="text-[0.6rem] text-volt">{now?.ampm}</span>
              </p>
              <p className="mt-1.5 font-mono text-[0.55rem] tracking-[0.1em] text-dim uppercase">{now?.date ?? " "}</p>

              <div className="mt-3 flex items-center gap-1.5 border-t border-white/10 pt-2.5">
                <span className="relative flex size-1.5">
                  <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-70 ${st?.tone ?? "bg-dim"}`} />
                  <span className={`relative inline-flex size-full rounded-full ${st?.tone ?? "bg-dim"}`} />
                </span>
                <span className="font-mono text-[0.55rem] tracking-[0.12em] whitespace-nowrap text-paper/80 uppercase">{st?.text ?? "…"}</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
