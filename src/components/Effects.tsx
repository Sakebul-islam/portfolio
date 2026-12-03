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

  // Custom cursor (dot + trailing ring) and 3D tilt on [data-tilt] — mouse only, never with reduced motion.
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduce) return;
    const html = document.documentElement;
    const dot = document.getElementById("fx-dot");
    const ring = document.getElementById("fx-ring");
    if (!dot || !ring) return;
    html.classList.add("fx-cursor");

    let mx = -100, my = -100, rx = -100, ry = -100;
    let raf = 0;
    let tilted: HTMLElement | null = null;
    const INTERACTIVE = "a, button, [role='button'], input, textarea, select, summary, label, [data-cursor='big']";

    // The ring eases toward the pointer; the loop stops once it has caught up (no idle rAF).
    const loop = () => {
      rx += (mx - rx) * 0.16;
      ry += (my - ry) * 0.16;
      ring.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
      raf = Math.abs(mx - rx) + Math.abs(my - ry) > 0.2 ? requestAnimationFrame(loop) : 0;
    };

    const untilt = () => {
      if (!tilted) return;
      tilted.style.setProperty("--rx", "0deg");
      tilted.style.setProperty("--ry", "0deg");
      tilted = null;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mx = e.clientX;
      my = e.clientY;
      if (!html.classList.contains("fx-cursor-on")) {
        rx = mx;
        ry = my;
        html.classList.add("fx-cursor-on");
      }
      dot.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
      if (!raf) raf = requestAnimationFrame(loop);

      const target = e.target as Element | null;
      ring.classList.toggle("is-big", !!target?.closest(INTERACTIVE));
      // Areas with their own cursor (e.g. the "View" pill on project shots) hide ours.
      html.classList.toggle("fx-cursor-hide", !!target?.closest("[class*='cursor-none']"));

      const t = target?.closest<HTMLElement>("[data-tilt]") ?? null;
      if (t !== tilted) untilt();
      if (t) {
        tilted = t;
        const r = t.getBoundingClientRect();
        const max = Number(t.dataset.tilt) || 6;
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        t.style.setProperty("--ry", `${(px * max).toFixed(2)}deg`);
        t.style.setProperty("--rx", `${(-py * max).toFixed(2)}deg`);
      }
    };
    const onDown = () => ring.classList.add("is-down");
    const onUp = () => ring.classList.remove("is-down");
    const onLeave = () => {
      html.classList.remove("fx-cursor-on");
      untilt();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      html.classList.remove("fx-cursor", "fx-cursor-on", "fx-cursor-hide");
    };
  }, []);

  return (
    <>
      <div aria-hidden className="grain pointer-events-none fixed inset-0 z-[90]" />
      <div aria-hidden id="fx-ring" className="fx-ring">
        <span />
      </div>
      <div aria-hidden id="fx-dot" className="fx-dot">
        <span />
      </div>
    </>
  );
}
