"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Expand, Maximize, Minimize, ZoomIn, ZoomOut } from "lucide-react";

const MIN = 0.1;
const MAX = 8;
const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));

/** Image viewer: fit to screen, zoom (buttons, wheel, double-click), drag to move, actual size, full screen. */
export default function ImageViewer({ src, alt }: { src: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [fit, setFit] = useState(1);
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const computeFit = useCallback(() => {
    const b = box.current;
    const i = img.current;
    if (!b || !i || !i.naturalWidth) return;
    const f = Math.min(1, (b.clientWidth - 32) / i.naturalWidth, (b.clientHeight - 32) / i.naturalHeight);
    setFit(f);
    setScale(f);
    setPos({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    const onFs = () => {
      setFull(document.fullscreenElement === box.current);
      setTimeout(computeFit, 50);
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("resize", computeFit);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("resize", computeFit);
    };
  }, [computeFit]);

  const zoom = (factor: number) => setScale((s) => clamp(s * factor));

  // The image may finish loading before this component hydrates — measure it then.
  useEffect(() => {
    const i = img.current;
    if (i?.complete && i.naturalWidth) {
      setNatural({ w: i.naturalWidth, h: i.naturalHeight });
      computeFit();
    }
  }, [computeFit]);

  // Wheel zoom needs a non-passive listener so the page itself doesn't scroll.
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setScale((s) => clamp(s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    };
    b.addEventListener("wheel", onWheel, { passive: false });
    return () => b.removeEventListener("wheel", onWheel);
  }, []);
  const zoomed = scale > fit + 0.001;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-ink-2">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2 text-xs text-dim">
        <button type="button" onClick={() => zoom(1 / 1.25)} aria-label="Zoom out" className="grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper">
          <ZoomOut className="size-4" />
        </button>
        <span className="w-14 text-center font-mono tabular-nums">{Math.round(scale * 100)}%</span>
        <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom in" className="grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper">
          <ZoomIn className="size-4" />
        </button>
        <button type="button" onClick={computeFit} className="rounded-md px-2.5 py-1.5 hover:bg-ink-3 hover:text-paper">
          Fit
        </button>
        <button
          type="button"
          onClick={() => {
            setScale(1);
            setPos({ x: 0, y: 0 });
          }}
          className="rounded-md px-2.5 py-1.5 hover:bg-ink-3 hover:text-paper"
        >
          Actual size
        </button>
        {natural && (
          <span className="ml-2 hidden font-mono sm:inline">
            {natural.w}×{natural.h}
          </span>
        )}
        <button
          type="button"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())}
          aria-label={full ? "Exit full screen" : "Full screen"}
          className="ml-auto grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper"
        >
          {full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
        </button>
      </div>
      <div
        ref={box}
        className={`relative h-[72vh] touch-none overflow-hidden bg-[repeating-conic-gradient(#ffffff08_0_25%,transparent_0_50%)] bg-[length:24px_24px] select-none ${
          zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
        } ${full ? "h-screen bg-ink" : ""}`}
        onDoubleClick={() => (zoomed ? computeFit() : setScale(clamp(fit * 2.5)))}
        onPointerDown={(e) => {
          if (!zoomed) return;
          drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setPos({ x: d.px + (e.clientX - d.x), y: d.py + (e.clientY - d.y) });
        }}
        onPointerUp={() => (drag.current = null)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={img}
          src={src}
          alt={alt}
          draggable={false}
          onLoad={(e) => {
            setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
            computeFit();
          }}
          style={{ transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px) scale(${scale})`, transformOrigin: "center" }}
          className="absolute top-1/2 left-1/2 max-w-none transition-transform duration-75"
        />
        {!zoomed && (
          <span className="pointer-events-none absolute right-3 bottom-3 hidden items-center gap-1 rounded-md bg-ink/70 px-2 py-1 text-[11px] text-dim sm:flex">
            <Expand className="size-3" /> Scroll or double-click to zoom
          </span>
        )}
      </div>
    </div>
  );
}
