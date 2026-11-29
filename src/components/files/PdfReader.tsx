"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, Loader2, Maximize, Minimize, MoveHorizontal, ZoomIn, ZoomOut } from "lucide-react";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/**
 * PDF reader (pdf.js): all pages in one scrolling view, rendered lazily as they come into sight.
 * Page number box + previous/next, zoom in/out, fit width, full screen, keyboard (← → + −).
 * The file is read from this site (/files/r/<name>/raw); pdf.js and its helpers load from /vendor/.
 * PDF scripts and forms are never run.
 */
export default function PdfReader({ src }: { src: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [fitScale, setFitScale] = useState(1);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [full, setFull] = useState(false);

  // Load the document.
  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    let destroyTask: (() => unknown) | null = null; // pdf.js 6: the loading task owns the document's lifetime
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const base = `/vendor/pdfjs-${pdfjs.version}/`;
        pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;
        const task = pdfjs.getDocument({
          url: src,
          cMapUrl: `${base}cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `${base}standard_fonts/`,
          wasmUrl: `${base}wasm/`,
          enableXfa: false,
        });
        destroyTask = () => task.destroy();
        task.onProgress = ({ loaded: l, total }: { loaded: number; total: number }) => total && setProgress(Math.round((l / total) * 100));
        loaded = await task.promise;
        if (cancelled) return void destroyTask();
        const s: { w: number; h: number }[] = [];
        for (let i = 1; i <= loaded.numPages; i++) {
          const vp = (await loaded.getPage(i)).getViewport({ scale: 1 });
          s.push({ w: vp.width, h: vp.height });
        }
        if (cancelled) return;
        setSizes(s);
        setDoc(loaded);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error && /password/i.test(e.message) ? "This PDF is password-protected." : "This PDF couldn't be opened.");
      }
    })();
    return () => {
      cancelled = true;
      destroyTask?.();
    };
  }, [src]);

  // Fit-to-width scale follows the reader's width.
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el || !sizes.length) return;
    const widest = Math.max(...sizes.map((s) => s.w));
    setFitScale(Math.max(0.25, (el.clientWidth - 48) / widest));
  }, [sizes]);
  useEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (scroller.current) ro.observe(scroller.current);
    const onFs = () => setFull(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      ro.disconnect();
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [measure]);

  const scale = zoom === "fit" ? fitScale : zoom;

  // Track the page in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !doc) return;
    const onScroll = () => {
      const mid = el.scrollTop + el.clientHeight / 3;
      const pages = el.querySelectorAll<HTMLElement>("[data-page]");
      let current = 1;
      pages.forEach((p) => {
        if (p.offsetTop <= mid) current = Number(p.dataset.page);
      });
      setPage(current);
      setPageInput(String(current));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [doc]);

  const goTo = useCallback(
    (n: number) => {
      if (!doc) return;
      const p = Math.min(doc.numPages, Math.max(1, n));
      scroller.current?.querySelector<HTMLElement>(`[data-page="${p}"]`)?.scrollIntoView({ block: "start" });
      setPage(p);
      setPageInput(String(p));
    },
    [doc],
  );

  const step = (dir: 1 | -1) => {
    const i = ZOOMS.findIndex((z) => (dir > 0 ? z > scale + 0.01 : z >= scale - 0.01));
    const next = dir > 0 ? ZOOMS[i === -1 ? ZOOMS.length - 1 : i] : ZOOMS[Math.max(0, (i === -1 ? ZOOMS.length : i) - 1)];
    setZoom(next);
  };

  // Keyboard shortcuts while the reader has focus.
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    if (e.key === "ArrowRight" || e.key === "PageDown") goTo(page + 1);
    else if (e.key === "ArrowLeft" || e.key === "PageUp") goTo(page - 1);
    else if (e.key === "+" || e.key === "=") step(1);
    else if (e.key === "-") step(-1);
    else return;
    e.preventDefault();
  };

  if (error)
    return <div className="rounded-xl border border-line bg-ink-2 p-10 text-center text-sm text-dim">{error} You can still download it.</div>;

  return (
    <div ref={wrap} tabIndex={-1} onKeyDown={onKey} className="flex flex-col overflow-hidden rounded-xl border border-line bg-ink-2 outline-none">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2 text-xs text-dim">
        <button type="button" onClick={() => goTo(page - 1)} disabled={!doc || page <= 1} aria-label="Previous page" className="grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper disabled:opacity-40">
          <ChevronLeft className="size-4" />
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            goTo(Number(pageInput) || 1);
          }}
          className="flex items-center gap-1.5"
        >
          <input
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value.replace(/\D/g, "").slice(0, 5))}
            onBlur={() => goTo(Number(pageInput) || page)}
            inputMode="numeric"
            aria-label="Page number"
            className="h-8 w-11 rounded-md border border-line bg-ink text-center font-mono text-paper tabular-nums outline-none focus:border-volt/60"
          />
          <span className="font-mono tabular-nums">/ {doc?.numPages ?? "–"}</span>
        </form>
        <button type="button" onClick={() => goTo(page + 1)} disabled={!doc || page >= (doc?.numPages ?? 1)} aria-label="Next page" className="grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper disabled:opacity-40">
          <ChevronRight className="size-4" />
        </button>
        <span className="mx-1 h-5 w-px bg-line" />
        <button type="button" onClick={() => step(-1)} aria-label="Zoom out" className="grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper">
          <ZoomOut className="size-4" />
        </button>
        <span className="w-12 text-center font-mono tabular-nums">{Math.round(scale * 100)}%</span>
        <button type="button" onClick={() => step(1)} aria-label="Zoom in" className="grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper">
          <ZoomIn className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom("fit")}
          aria-pressed={zoom === "fit"}
          className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 hover:bg-ink-3 hover:text-paper ${zoom === "fit" ? "text-volt" : ""}`}
        >
          <MoveHorizontal className="size-3.5" /> Fit width
        </button>
        <button
          type="button"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())}
          aria-label={full ? "Exit full screen" : "Full screen"}
          className="ml-auto grid size-8 place-items-center rounded-md hover:bg-ink-3 hover:text-paper"
        >
          {full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
        </button>
      </div>
      <div ref={scroller} className={`overflow-auto bg-[#1b1b1f] ${full ? "h-[calc(100vh-49px)]" : "h-[80vh]"}`}>
        {!doc ? (
          <div className="grid h-full place-items-center text-sm text-dim">
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" /> Opening PDF{progress ? ` · ${progress}%` : "…"}
            </span>
          </div>
        ) : (
          <div className="flex min-w-fit flex-col items-center gap-4 px-6 py-6">
            {sizes.map((s, i) => (
              <PdfPage key={i} doc={doc} n={i + 1} w={s.w} h={s.h} scale={scale} root={scroller} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One page: a sized placeholder that renders its canvas only when near the screen. */
function PdfPage({ doc, n, w, h, scale, root }: { doc: PDFDocumentProxy; n: number; w: number; h: number; scale: number; root: React.RefObject<HTMLDivElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { root: root.current, rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    if (!visible) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    (async () => {
      const p = await doc.getPage(n);
      const c = canvas.current;
      if (cancelled || !c) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = p.getViewport({ scale: scale * dpr });
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      task = p.render({ canvas: c, viewport: vp });
      await task.promise.catch(() => {});
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, doc, n, scale]);

  return (
    <div ref={box} data-page={n} style={{ width: w * scale, height: h * scale }} className="relative shrink-0 bg-white shadow-lg shadow-black/40">
      {visible && <canvas ref={canvas} style={{ width: "100%", height: "100%" }} aria-label={`Page ${n}`} />}
    </div>
  );
}
