"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

const EASE = [0.76, 0, 0.24, 1] as const;
const DURATION = 900; // ms of "loading" before the curtain opens (kept short: content first)
const WORDS = ["Designing", "Developing", "Shipping"];
const NAME = "Sakebul Islam";

/** The SI mark, drawn stroke-by-stroke. */
function DrawnMark() {
  return (
    <motion.svg
      viewBox="0 0 40 40"
      className="size-20 sm:size-24"
      initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
      animate={{ scale: 1, rotate: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.rect
        width="40"
        height="40"
        rx="11"
        fill="var(--volt)"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
      />
      <motion.path
        d="M21.7 12.4 A5 5 0 1 0 16.5 19 A5 5 0 1 1 11.3 25.6"
        fill="none"
        stroke="var(--on-volt)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.55, delay: 0.1, ease: "easeInOut" }}
      />
      <motion.line
        x1="27.5"
        y1="9.5"
        x2="27.5"
        y2="28.5"
        stroke="var(--on-volt)"
        strokeWidth="4"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1, opacity: [1, 1, 0, 1, 0, 1] }}
        transition={{ pathLength: { duration: 0.25, delay: 0.6 }, opacity: { duration: 0.6, delay: 0.85, times: [0, 0.2, 0.35, 0.5, 0.65, 0.8] } }}
      />
    </motion.svg>
  );
}

/** Intro shown once per browser session: drawn logo, name reveal, cycling word, progress line, split-curtain exit. */
export default function Preloader() {
  const [show, setShow] = useState(true);
  const [count, setCount] = useState(0);
  const [word, setWord] = useState(0);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("intro-seen") === "1";
    } catch {}
    // Mark as seen only once the intro has actually played (React may run this effect twice in dev).
    const markSeen = () => {
      try {
        sessionStorage.setItem("intro-seen", "1");
      } catch {}
    };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Skip the intro on Data Saver / slow connections — content first.
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const slow = Boolean(conn?.saveData) || /(^|-)2g|3g/.test(conn?.effectiveType ?? "");
    if (seen || reduce || slow) {
      const t = setTimeout(() => setShow(false), 0);
      return () => clearTimeout(t);
    }
    document.documentElement.style.overflow = "hidden";
    // Timers (not rAF) so the intro still finishes in background tabs.
    const start = Date.now();
    const id = setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / DURATION);
      setCount(Math.round(100 * (1 - Math.pow(1 - p, 3))));
      setWord(Math.min(WORDS.length - 1, Math.floor(p * WORDS.length)));
      if (p >= 1) clearInterval(id);
    }, 20);
    const done = setTimeout(() => {
      markSeen();
      setShow(false);
      document.documentElement.style.overflow = "";
    }, DURATION + 150);
    return () => {
      clearInterval(id);
      clearTimeout(done);
      document.documentElement.style.overflow = "";
    };
  }, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div key="pre" aria-hidden className="preloader pointer-events-auto fixed inset-0 z-[100]" exit={{ transition: { duration: 0.65 } }}>
          {/* Split curtain: top half lifts, bottom half drops */}
          <motion.div className="absolute inset-x-0 top-0 h-1/2 bg-ink" exit={{ y: "-100%" }} transition={{ duration: 0.6, ease: EASE, delay: 0.05 }} />
          <motion.div className="absolute inset-x-0 bottom-0 h-1/2 bg-ink" exit={{ y: "100%" }} transition={{ duration: 0.6, ease: EASE, delay: 0.05 }} />

          {/* Content (fades before the curtain opens) */}
          <motion.div className="absolute inset-0" exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.3 }}>
            {/* glow + grid */}
            <div className="absolute top-1/2 left-1/2 size-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-volt/[0.07] blur-3xl" />
            <div
              className="absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage: "linear-gradient(var(--paper) 1px, transparent 1px), linear-gradient(90deg, var(--paper) 1px, transparent 1px)",
                backgroundSize: "64px 64px",
                maskImage: "radial-gradient(ellipse at center, #000 30%, transparent 70%)",
                WebkitMaskImage: "radial-gradient(ellipse at center, #000 30%, transparent 70%)",
              }}
            />

            {/* corner labels */}
            <div className="label absolute top-6 left-6 sm:top-8 sm:left-10">Portfolio</div>
            <div className="label absolute top-6 right-6 sm:top-8 sm:right-10">©2026</div>
            <div className="label absolute bottom-10 left-6 sm:left-10">Dhaka, BD</div>
            <div className="absolute right-6 bottom-9 font-mono text-sm text-paper tabular-nums sm:right-10">
              {String(count).padStart(3, "0")}
              <span className="text-dim">%</span>
            </div>

            {/* center */}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-7 px-6 text-center">
              <DrawnMark />
              <h1 className="flex overflow-hidden text-4xl leading-none font-medium tracking-[-0.04em] sm:text-6xl">
                {NAME.split("").map((ch, i) => (
                  <motion.span
                    key={i}
                    className="inline-block whitespace-pre"
                    initial={{ y: "110%" }}
                    animate={{ y: 0 }}
                    transition={{ duration: 0.7, delay: 0.35 + i * 0.035, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {ch}
                  </motion.span>
                ))}
              </h1>
              <div className="relative h-8 w-full overflow-hidden sm:h-9">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.p
                    key={WORDS[word]}
                    className="serif absolute inset-x-0 text-2xl text-volt sm:text-3xl"
                    initial={{ y: "100%", opacity: 0, filter: "blur(6px)" }}
                    animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
                    exit={{ y: "-100%", opacity: 0, filter: "blur(6px)" }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {WORDS[word]} for the web
                  </motion.p>
                </AnimatePresence>
              </div>
            </div>

            {/* progress line */}
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-paper/10">
              <div className="h-full origin-left bg-volt shadow-[0_0_14px_var(--volt)]" style={{ transform: `scaleX(${count / 100})` }} />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
