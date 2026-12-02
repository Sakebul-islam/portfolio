"use client";
import { motion } from "motion/react";
import type { ReactNode } from "react";

const ease = [0.22, 1, 0.36, 1] as const;

export function Reveal({
  children,
  delay = 0,
  className,
  y = 32,
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  y?: number;
  /** Render as a list item so it can sit directly inside <ul>/<ol> (valid list markup). */
  as?: "div" | "li";
}) {
  const Comp = as === "li" ? motion.li : motion.div;
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.9, delay, ease }}
    >
      {children}
    </Comp>
  );
}

/** Masked line-by-line headline reveal. */
export function LineReveal({ lines, className }: { lines: ReactNode[]; className?: string }) {
  return (
    <span className={className}>
      {lines.map((l, i) => (
        <span key={i} className="block overflow-hidden pb-[0.08em]">
          <motion.span
            className="block"
            initial={{ y: "105%" }}
            whileInView={{ y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 1, delay: i * 0.08, ease }}
          >
            {l}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

export function SectionHead({
  index,
  label,
  title,
  aside,
  divider = true,
}: {
  index: string;
  label: string;
  title: ReactNode[];
  aside?: ReactNode;
  /** false when something right above already draws a line (e.g. the tech-stack strip above About). */
  divider?: boolean;
}) {
  return (
    <div className={`mb-12 grid gap-6 md:mb-14 md:grid-cols-12 ${divider ? "border-t border-line pt-16 md:pt-20" : ""}`}>
      <p className="label md:col-span-3">
        ({index}) {label}
      </p>
      <h2 className="text-4xl leading-[0.95] font-medium tracking-tight sm:text-6xl md:col-span-7">
        <LineReveal lines={title} />
      </h2>
      {aside && <div className="self-end md:col-span-2 md:text-right">{aside}</div>}
    </div>
  );
}
