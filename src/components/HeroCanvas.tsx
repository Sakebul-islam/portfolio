"use client";
import { useEffect, useRef } from "react";

/**
 * The hero's living dot field (canvas 2D, no libraries):
 * - a slow light wave drifts across the grid all the time;
 * - dots near the mouse swell, turn lime and lean away from it;
 * - on load, and on every click in the hero, a ripple rings out from that point.
 * Pauses off screen and in background tabs; with reduced motion it draws one still frame.
 */
export default function HeroCanvas({ origin = { x: 0.78, y: 0.42 } }: { origin?: { x: number; y: number } }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    let w = 0, h = 0, dpr = 1, gap = 28;
    let dots: { x: number; y: number }[] = [];
    let base = "244,243,238", hot = "212,255,63", light = false;

    const rgb = (hex: string) => {
      const m = hex.trim().replace("#", "");
      const n = parseInt(m.length === 3 ? [...m].map((c) => c + c).join("") : m, 16);
      return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
    };
    const readColours = () => {
      const s = getComputedStyle(document.documentElement);
      light = document.documentElement.dataset.theme === "light";
      base = rgb(s.getPropertyValue("--paper") || "#f4f3ee");
      // Lime is unreadable on the light background: use the deep green there.
      hot = rgb(s.getPropertyValue(light ? "--volt-text" : "--volt") || "#d4ff3f");
    };

    const size = () => {
      const r = host.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gap = w < 640 ? 24 : 28;
      dots = [];
      const ox = (w % gap) / 2, oy = (h % gap) / 2;
      for (let y = oy; y <= h; y += gap) for (let x = ox; x <= w; x += gap) dots.push({ x, y });
    };

    // Pointer (eased) and ripples.
    let mx = -9999, my = -9999, ex = -9999, ey = -9999;
    const ripples: { x: number; y: number; t0: number }[] = [];
    const start = performance.now();
    ripples.push({ x: 0, y: 0, t0: start + 700 }); // placed once we know the size

    const R = 170; // pointer reach
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      ex += (mx - ex) * 0.14;
      ey += (my - ey) * 0.14;
      const baseA = light ? 0.16 : 0.13;

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        let x = d.x, y = d.y;
        // Ambient: a soft diagonal wave of light.
        const wave = Math.sin(x * 0.011 + y * 0.007 - t * 1.1) * 0.5 + 0.5;
        let a = baseA + wave * wave * 0.12;
        let r = 1 + wave * 0.25;
        let heat = 0;

        // Pointer: swell, warm and lean away.
        const dx = x - ex, dy = y - ey;
        const dist = Math.hypot(dx, dy);
        if (dist < R) {
          const f = 1 - dist / R;
          const e = f * f * (3 - 2 * f);
          x += (dx / (dist || 1)) * e * 10;
          y += (dy / (dist || 1)) * e * 10;
          r += e * 1.9;
          a += e * 0.6;
          heat = e;
        }

        // Ripples: a bright ring that travels outward and fades.
        for (let k = 0; k < ripples.length; k++) {
          const rp = ripples[k];
          const age = (now - rp.t0) / 1000;
          if (age < 0 || age > 2.2) continue;
          const front = age * 520;
          const off = Math.abs(Math.hypot(d.x - rp.x, d.y - rp.y) - front);
          if (off < 60) {
            const f = (1 - off / 60) * (1 - age / 2.2);
            r += f * 1.6;
            a += f * 0.55;
            heat = Math.max(heat, f);
          }
        }

        ctx.fillStyle = heat > 0.05 ? `rgba(${hot},${Math.min(1, a)})` : `rgba(${base},${Math.min(1, a)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Forget finished ripples (keep the array tiny).
      for (let k = ripples.length - 1; k >= 0; k--) if (now - ripples[k].t0 > 2400) ripples.splice(k, 1);
    };

    readColours();
    size();
    ripples[0].x = w * origin.x;
    ripples[0].y = h * origin.y;

    if (reduce) {
      draw(start);
      const still = () => {
        readColours();
        size();
        draw(start);
      };
      const mo = new MutationObserver(still);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      window.addEventListener("resize", still);
      return () => {
        mo.disconnect();
        window.removeEventListener("resize", still);
      };
    }

    let raf = 0, visible = true;
    const loop = (now: number) => {
      draw(now);
      raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const resume = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      resume();
    });
    io.observe(host);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = host.getBoundingClientRect();
      mx = e.clientX - r.left;
      my = e.clientY - r.top;
      if (ex < -9000) {
        ex = mx;
        ey = my;
      }
    };
    const onLeave = () => {
      mx = my = -9999;
    };
    const onDown = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) return;
      if (ripples.length < 4) ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, t0: performance.now() });
    };
    const ro = new ResizeObserver(() => size());
    ro.observe(host);
    const mo = new MutationObserver(readColours);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    if (finePointer) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
    }
    host.addEventListener("pointerdown", onDown);
    document.addEventListener("visibilitychange", resume);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("pointerdown", onDown);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [origin.x, origin.y]);

  return <canvas ref={ref} aria-hidden className="hero-canvas pointer-events-none absolute inset-0 z-0" />;
}
