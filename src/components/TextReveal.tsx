"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";

// Words go from a readable grey (--reveal-from) to the theme's text colour (--paper): colour, not opacity, so
// every word always passes WCAG contrast for large text, even before it "lights up". Both are CSS variables,
// so the effect works in the dark AND the light theme.
function Word({ w, p, range }: { w: string; p: MotionValue<number>; range: [number, number] }) {
  const mix = useTransform(p, range, [0, 100]);
  const color = useTransform(mix, (m) => `color-mix(in oklab, var(--paper) ${m.toFixed(1)}%, var(--reveal-from))`);
  return (
    <motion.span style={{ color }} className="mr-[0.25em] inline-block">
      {w}
    </motion.span>
  );
}

/** Words light up one by one as the paragraph scrolls through the viewport. */
export default function TextReveal({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });
  const words = text.split(" ");
  return (
    <p ref={ref} className="text-2xl leading-snug font-medium tracking-tight text-pretty sm:text-4xl">
      {words.map((w, i) => (
        <Word key={i} w={w} p={scrollYProgress} range={[i / words.length, (i + 1) / words.length]} />
      ))}
    </p>
  );
}
