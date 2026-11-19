"use client";
import { useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

/** Small animated tooltip (hover or keyboard focus). Wrap any button/link. */
export default function Tooltip({
  label,
  hint,
  side = "top",
  children,
}: {
  label: string;
  hint?: string;
  side?: "top" | "bottom";
  children: React.ReactNode;
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  const top = side === "top";
  return (
    <span
      className="relative inline-flex"
      onPointerEnter={() => setShow(true)}
      onPointerLeave={() => setShow(false)}
      onFocusCapture={() => setShow(true)}
      onBlurCapture={() => setShow(false)}
      aria-describedby={show ? id : undefined}
    >
      {children}
      <AnimatePresence>
        {show && (
          <motion.span
            id={id}
            role="tooltip"
            initial={{ opacity: 0, y: top ? 6 : -6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: top ? 4 : -4, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className={`pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap ${top ? "bottom-[calc(100%+10px)]" : "top-[calc(100%+10px)]"}`}
          >
            <span className="relative block rounded-md border border-white/10 bg-paper px-2.5 py-1.5 text-center text-xs font-medium text-ink shadow-[0_10px_30px_-10px_rgba(0,0,0,.8)]">
              {label}
              {hint && <span className="block text-[0.65rem] font-normal text-ink/60">{hint}</span>}
              <span
                aria-hidden
                className={`absolute left-1/2 size-2 -translate-x-1/2 rotate-45 bg-paper ${top ? "-bottom-1" : "-top-1"}`}
              />
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
