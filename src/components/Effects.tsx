"use client";
import { useEffect } from "react";
import Lenis from "lenis";

/**
 * Site-wide effects:
 *  - inertial smooth scroll (skipped for reduced motion)
 *  - button cursor spotlight (--x/--y on any .btn) and magnetic pull on .btn-magnetic
 *  - film grain overlay
 */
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

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (!fine) return; // touch screens: no hover effects
    let current: HTMLElement | null = null;

    const reset = (el: HTMLElement) => {
      el.style.setProperty("--mx", "0px");
      el.style.setProperty("--my", "0px");
    };

    const onMove = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(".btn");
      if (current && current !== el) reset(current);
      current = el ?? null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      el.style.setProperty("--x", `${x}px`);
      el.style.setProperty("--y", `${y}px`);
      if (!reduce && el.classList.contains("btn-magnetic")) {
        const dx = ((x - r.width / 2) / r.width) * 10; // max ≈ ±5px
        const dy = ((y - r.height / 2) / r.height) * 8;
        el.style.setProperty("--mx", `${dx.toFixed(2)}px`);
        el.style.setProperty("--my", `${dy.toFixed(2)}px`);
      }
    };
    const onLeave = () => current && reset(current);

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <div aria-hidden className="grain pointer-events-none fixed inset-0 z-[90]" />;
}
