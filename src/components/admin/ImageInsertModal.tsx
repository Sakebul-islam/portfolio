"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Crop, FlipHorizontal2, ImageUp, LoaderCircle, RotateCcw, RotateCw, SlidersHorizontal, Upload, X } from "lucide-react";
import { uploadToCloudinary } from "./cloudinary-upload";

type Rect = { x: number; y: number; w: number; h: number }; // normalised 0–1, relative to the rotated image
type Handle = "move" | "nw" | "ne" | "sw" | "se";

const ASPECTS = [
  { id: "free", label: "Free", v: null },
  { id: "16:9", label: "16:9", v: 16 / 9 },
  { id: "4:3", label: "4:3", v: 4 / 3 },
  { id: "3:2", label: "3:2", v: 3 / 2 },
  { id: "1:1", label: "1:1", v: 1 },
] as const;
const WIDTHS = [800, 1200, 1600, 2000, 0]; // 0 = original
const MAX_FILE = 15 * 1024 * 1024;
const MIN = 0.05;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const prettyName = (name: string) =>
  name
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Largest centred crop with the given aspect (in pixels) for an image of W×H. */
function fitAspect(a: number | null, W: number, H: number): Rect {
  if (!a) return { x: 0, y: 0, w: 1, h: 1 };
  const imgA = W / H;
  const w = imgA > a ? a / imgA : 1;
  const h = imgA > a ? 1 : imgA / a;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

/**
 * Upload → edit (crop, aspect, rotate, flip, brightness/contrast/saturation, resize, format) → Cloudinary → insert.
 * Everything is done in the browser with <canvas>; only the final image is uploaded.
 */
export default function ImageInsertModal({
  open,
  initialFile,
  defaultAlt = "",
  onClose,
  onInsert,
}: {
  open: boolean;
  initialFile?: File | null;
  defaultAlt?: string;
  onClose: () => void;
  onInsert: (img: { url: string; alt: string; caption: string }) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [rot, setRot] = useState(0);
  const [flip, setFlip] = useState(false);
  const [aspect, setAspect] = useState<(typeof ASPECTS)[number]["id"]>("free");
  const [crop, setCrop] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [fx, setFx] = useState({ brightness: 100, contrast: 100, saturate: 100 });
  const [width, setWidth] = useState(1600);
  const [format, setFormat] = useState<"image/webp" | "image/jpeg" | "image/png">("image/webp");
  const [quality, setQuality] = useState(0.85);
  const [alt, setAlt] = useState("");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [box, setBox] = useState({ w: 640, h: 420 });

  const fileRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ mode: Handle; x: number; y: number; r: Rect } | null>(null);

  const reset = useCallback(() => {
    setFile(null);
    setImg(null);
    setRot(0);
    setFlip(false);
    setAspect("free");
    setCrop({ x: 0, y: 0, w: 1, h: 1 });
    setFx({ brightness: 100, contrast: 100, saturate: 100 });
    setAlt("");
    setCaption("");
  }, []);

  const pick = useCallback(
    (f: File | null | undefined) => {
      if (!f) return;
      if (!f.type.startsWith("image/")) return void toast.error("Please choose an image file.");
      if (f.size > MAX_FILE) return void toast.error("Image must be under 15 MB.");
      setFile(f);
      setAlt((a) => a || defaultAlt || prettyName(f.name));
    },
    [defaultAlt],
  );

  // Open with a file that was dropped/pasted into the editor.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => (initialFile ? pick(initialFile) : setAlt(defaultAlt)), 0);
    return () => clearTimeout(t);
  }, [open, initialFile, defaultAlt, pick]);

  // Load the chosen file.
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      setImg(el);
      setRot(0);
      setFlip(false);
      setCrop({ x: 0, y: 0, w: 1, h: 1 });
      setAspect("free");
      if (el.naturalWidth < 800) setWidth(0);
    };
    el.onerror = () => toast.error("Couldn't read that image.");
    el.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Paste an image (Ctrl+V) while the picker is open; Escape closes.
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        pick(f);
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && close();
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKey);
    };
  });

  // Fit the preview to the available space.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.max(240, e.contentRect.width), h: Math.max(220, Math.min(460, window.innerHeight * 0.5)) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [img]);

  const W = img ? (rot % 180 ? img.naturalHeight : img.naturalWidth) : 1;
  const H = img ? (rot % 180 ? img.naturalWidth : img.naturalHeight) : 1;
  const scale = Math.min(box.w / W, box.h / H);
  const dw = Math.round(W * scale);
  const dh = Math.round(H * scale);
  const filter = `brightness(${fx.brightness}%) contrast(${fx.contrast}%) saturate(${fx.saturate}%)`;
  const aspectV = ASPECTS.find((a) => a.id === aspect)?.v ?? null;

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, s: number) => {
      if (!img) return;
      ctx.save();
      ctx.filter = filter;
      ctx.translate((W * s) / 2, (H * s) / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(flip ? -1 : 1, 1);
      ctx.drawImage(img, (-img.naturalWidth * s) / 2, (-img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
      ctx.restore();
    },
    [img, W, H, rot, flip, filter],
  );

  // Live preview.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(dw * dpr);
    c.height = Math.round(dh * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    draw(ctx, scale * dpr);
  }, [img, dw, dh, scale, draw]);

  const out = useMemo(() => {
    const cw = Math.max(1, Math.round(crop.w * W));
    const ch = Math.max(1, Math.round(crop.h * H));
    const ow = width && width < cw ? width : cw;
    return { w: ow, h: Math.max(1, Math.round((ow * ch) / cw)) };
  }, [crop, W, H, width]);

  function setAspectPreset(id: (typeof ASPECTS)[number]["id"]) {
    setAspect(id);
    setCrop(fitAspect(ASPECTS.find((a) => a.id === id)?.v ?? null, W, H));
  }

  function rotate(dir: 1 | -1) {
    setRot((r) => (r + (dir === 1 ? 90 : 270)) % 360);
    // Dimensions swap → re-fit the crop for the new orientation.
    const nW = H;
    const nH = W;
    setCrop(fitAspect(aspectV, nW, nH));
  }

  /* ── crop box dragging ── */
  function onDown(e: React.PointerEvent, mode: Handle) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, r: crop };
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / dw;
    const dy = (e.clientY - d.y) / dh;
    const r = d.r;
    if (d.mode === "move") {
      setCrop({ ...r, x: clamp(r.x + dx, 0, 1 - r.w), y: clamp(r.y + dy, 0, 1 - r.h) });
      return;
    }
    const west = d.mode === "nw" || d.mode === "sw";
    const north = d.mode === "nw" || d.mode === "ne";
    let w = clamp(west ? r.w - dx : r.w + dx, MIN, 1);
    let h = clamp(north ? r.h - dy : r.h + dy, MIN, 1);
    if (aspectV) h = (w * W) / H / aspectV; // keep the aspect ratio (in pixels)
    let x = west ? r.x + r.w - w : r.x;
    let y = north ? r.y + r.h - h : r.y;
    if (x < 0 || y < 0 || x + w > 1.0001 || y + h > 1.0001) {
      if (aspectV) return; // would leave the image — ignore this move
      x = Math.max(0, x);
      y = Math.max(0, y);
      w = Math.min(w, 1 - x);
      h = Math.min(h, 1 - y);
    }
    if (h < MIN) return;
    setCrop({ x, y, w, h });
  }
  function onUp() {
    drag.current = null;
  }

  function close() {
    reset();
    onClose();
  }

  async function insert() {
    if (!img || !file) return;
    if (!alt.trim()) return void toast.error("Add alt text — it describes the image for screen readers and Google.");
    setBusy(true);
    const t = toast.loading("Processing & uploading…");
    try {
      // Full-resolution render (capped for memory), then crop + resize.
      const cap = Math.min(1, 4096 / Math.max(W, H));
      const full = document.createElement("canvas");
      full.width = Math.round(W * cap);
      full.height = Math.round(H * cap);
      draw(full.getContext("2d")!, cap);
      const cx = crop.x * full.width;
      const cy = crop.y * full.height;
      const cw = crop.w * full.width;
      const ch = crop.h * full.height;
      const o = document.createElement("canvas");
      o.width = Math.min(out.w, Math.round(cw));
      o.height = Math.max(1, Math.round((o.width * ch) / cw));
      const octx = o.getContext("2d")!;
      octx.imageSmoothingQuality = "high";
      if (format === "image/jpeg") {
        octx.fillStyle = "#ffffff";
        octx.fillRect(0, 0, o.width, o.height);
      }
      octx.drawImage(full, cx, cy, cw, ch, 0, 0, o.width, o.height);
      const blob = await new Promise<Blob | null>((r) => o.toBlob(r, format, quality));
      if (!blob) throw new Error("Couldn't process the image.");
      const ext = format.split("/")[1];
      const name = `${(alt || "image").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50) || "image"}.${ext}`;
      const up = await uploadToCloudinary(blob, "blog", name);
      // Let Cloudinary serve the best format/quality per browser.
      const url = up.url.replace("/image/upload/", "/image/upload/f_auto,q_auto/");
      toast.success(`Uploaded (${o.width}×${o.height}, ${Math.round(blob.size / 1024)} KB)`, { id: t });
      onInsert({ url, alt: alt.trim(), caption: caption.trim() });
      reset();
    } catch (err) {
      toast.error((err as Error).message, { id: t });
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  const btn = "inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs text-dim transition hover:border-paper/30 hover:text-paper";
  const slider = (key: keyof typeof fx, label: string) => (
    <label className="block space-y-1">
      <span className="flex justify-between text-[11px] text-dim">
        {label} <span className="font-mono">{fx[key]}%</span>
      </span>
      <input type="range" min={50} max={150} value={fx[key]} onChange={(e) => setFx({ ...fx, [key]: Number(e.target.value) })} className="w-full accent-[var(--volt)]" />
    </label>
  );

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-ink/75 p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label="Insert image">
      <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-ink-2 shadow-2xl">
        {/* header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <p className="flex items-center gap-2 font-medium">
            <ImageUp className="size-4 text-volt" /> {img ? "Edit image" : "Insert image"}
          </p>
          <button type="button" onClick={close} disabled={busy} aria-label="Close" className="grid size-8 place-items-center rounded-md text-dim hover:bg-ink-3 hover:text-paper">
            <X className="size-4" />
          </button>
        </div>

        {!img ? (
          /* ── step 1: pick ── */
          <div className="p-5 sm:p-8">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                pick(e.dataTransfer.files?.[0]);
              }}
              className={`flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-16 text-center transition ${
                dragOver ? "border-volt bg-volt/[0.06]" : "border-line hover:border-paper/30"
              }`}
            >
              {file ? <LoaderCircle className="size-8 animate-spin text-volt" /> : <Upload className="size-8 text-dim" />}
              <span className="text-base">{file ? "Loading…" : "Drop an image, click to choose, or paste (Ctrl+V)"}</span>
              <span className="text-xs text-dim">JPG, PNG, WebP, GIF · up to 15 MB · you can crop and adjust it next</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        ) : (
          /* ── step 2: edit ── */
          <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 border-b border-line bg-ink p-4 lg:border-r lg:border-b-0">
              <div ref={stageRef} className="grid place-items-center" style={{ minHeight: box.h }}>
                <div className="relative select-none" style={{ width: dw, height: dh, touchAction: "none" }}>
                  <canvas ref={canvasRef} style={{ width: dw, height: dh }} className="block" />
                  {/* dim everything outside the crop (clipped to the image) */}
                  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
                    <div
                      className="absolute shadow-[0_0_0_9999px_rgba(10,10,11,0.62)]"
                      style={{ left: crop.x * dw, top: crop.y * dh, width: crop.w * dw, height: crop.h * dh }}
                    />
                  </div>
                  {/* crop box */}
                  <div
                    className="absolute cursor-move border border-volt"
                    style={{ left: crop.x * dw, top: crop.y * dh, width: crop.w * dw, height: crop.h * dh }}
                    onPointerDown={(e) => onDown(e, "move")}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                  >
                    {/* rule-of-thirds guides */}
                    <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                      {Array.from({ length: 9 }).map((_, i) => (
                        <span key={i} className="border-paper/15 [&:not(:nth-child(3n))]:border-r [&:nth-child(-n+6)]:border-b" />
                      ))}
                    </div>
                    {(["nw", "ne", "sw", "se"] as const).map((h) => (
                      <span
                        key={h}
                        onPointerDown={(e) => onDown(e, h)}
                        onPointerMove={onMove}
                        onPointerUp={onUp}
                        className={`absolute size-3.5 rounded-sm border-2 border-ink bg-volt ${h.includes("n") ? "-top-[7px]" : "-bottom-[7px]"} ${
                          h.includes("w") ? "-left-[7px]" : "-right-[7px]"
                        } ${h === "nw" || h === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button type="button" className={btn} onClick={() => rotate(-1)}>
                  <RotateCcw className="size-3.5" /> Rotate left
                </button>
                <button type="button" className={btn} onClick={() => rotate(1)}>
                  <RotateCw className="size-3.5" /> Rotate right
                </button>
                <button type="button" className={`${btn} ${flip ? "border-volt/50 text-volt" : ""}`} onClick={() => setFlip((f) => !f)}>
                  <FlipHorizontal2 className="size-3.5" /> Flip
                </button>
                <button type="button" className={btn} onClick={() => setAspectPreset(aspect)}>
                  <Crop className="size-3.5" /> Reset crop
                </button>
                <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
                  <Upload className="size-3.5" /> Replace
                </button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
              </div>
            </div>

            {/* controls */}
            <div className="space-y-5 p-5">
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-paper/80">
                  <Crop className="size-3.5 text-volt" /> Crop
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ASPECTS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAspectPreset(a.id)}
                      className={`h-8 rounded-md border px-2.5 font-mono text-xs transition ${aspect === a.id ? "border-volt bg-volt/10 text-volt" : "border-line text-dim hover:text-paper"}`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="flex items-center justify-between text-xs font-medium text-paper/80">
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="size-3.5 text-volt" /> Adjust
                  </span>
                  {(fx.brightness !== 100 || fx.contrast !== 100 || fx.saturate !== 100) && (
                    <button type="button" onClick={() => setFx({ brightness: 100, contrast: 100, saturate: 100 })} className="text-[11px] font-normal text-dim hover:text-paper">
                      Reset
                    </button>
                  )}
                </p>
                {slider("brightness", "Brightness")}
                {slider("contrast", "Contrast")}
                {slider("saturate", "Saturation")}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-dim">Max width</span>
                  <select value={width} onChange={(e) => setWidth(Number(e.target.value))} className="h-9 w-full rounded-md border border-line bg-ink px-2 text-sm">
                    {WIDTHS.map((w) => (
                      <option key={w} value={w}>
                        {w ? `${w}px` : "Original"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-dim">Format</span>
                  <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className="h-9 w-full rounded-md border border-line bg-ink px-2 text-sm">
                    <option value="image/webp">WebP</option>
                    <option value="image/jpeg">JPEG</option>
                    <option value="image/png">PNG</option>
                  </select>
                </label>
              </div>
              {format !== "image/png" && (
                <label className="block space-y-1">
                  <span className="flex justify-between text-[11px] text-dim">
                    Quality <span className="font-mono">{Math.round(quality * 100)}</span>
                  </span>
                  <input type="range" min={50} max={100} value={Math.round(quality * 100)} onChange={(e) => setQuality(Number(e.target.value) / 100)} className="w-full accent-[var(--volt)]" />
                </label>
              )}

              <div className="space-y-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-dim">Alt text (required — for accessibility & SEO)</span>
                  <input value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="What the image shows" className="h-9 w-full rounded-md border border-line bg-ink px-2.5 text-sm outline-none focus:border-volt/60" />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-dim">Caption (optional, shown under the image)</span>
                  <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. The new DevTools panel" className="h-9 w-full rounded-md border border-line bg-ink px-2.5 text-sm outline-none focus:border-volt/60" />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5">
          <p className="font-mono text-xs text-dim">{img ? `${out.w} × ${out.h}px · ${format.split("/")[1].toUpperCase()} → Cloudinary` : "Saved to Cloudinary → portfolio/blog"}</p>
          <div className="flex gap-2">
            <button type="button" onClick={close} disabled={busy} className="h-9 rounded-lg px-3 text-sm text-dim hover:text-paper">
              Cancel
            </button>
            <button type="button" onClick={insert} disabled={!img || busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-50">
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />} Upload & insert
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
