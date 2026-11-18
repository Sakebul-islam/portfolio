"use client";
import { useEffect } from "react";
import Lenis from "lenis";

/** Inertial smooth scroll (skipped for reduced motion) + film grain overlay. */
export default function Effects() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ lerp: 0.1, anchors: { offset: -72 } });
    let raf = 0;
    const loop = (t: number) => {
      lenis.raf(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
    };
  }, []);

  return <div aria-hidden className="grain pointer-events-none fixed inset-0 z-[90]" />;
}
