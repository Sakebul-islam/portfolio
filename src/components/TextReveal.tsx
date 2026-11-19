"use client";
import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";

// Words go from a readable grey to full white (colour, not opacity — so every word always passes
// WCAG contrast for large text, even before it "lights up").
const FROM = "#77777f"; // 4.46:1 on --ink
const TO = "#f4f3ee"; // --paper

function Word({ w, p, range }: { w: string; p: MotionValue<number>; range: [number, number] }) {
  const color = useTransform(p, range, [FROM, TO]);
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
