"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, LoaderCircle, X } from "lucide-react";
import { inputCls } from "../fields";
import { dayLabel } from "./time";

export type PopoverPos = { x: number; y: number };

/** Places a floating panel near a point, kept inside the viewport (call from event handlers). */
export function placeNear(x: number, y: number, w = 300, h = 300): PopoverPos {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  return { x: Math.max(8, Math.min(x, vw - w - 8)), y: Math.max(8, Math.min(y, vh - h - 8)) };
}

/**
 * Floating panel with a click-away backdrop. On open it focuses `[data-autofocus]` (or the first control);
 * Escape closes it, and focus goes back to whatever opened it.
 */
export function Floating({
  pos,
  label,
  onClose,
  children,
  width = 300,
  role = "dialog",
}: {
  pos: PopoverPos;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
  role?: "dialog" | "menu";
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const el = panel.current;
    const opener = document.activeElement as HTMLElement | null;
    (el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>("input, select, button, a[href]"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const active = document.activeElement;
      // Only restore if focus didn't already move somewhere meaningful.
      if (opener?.isConnected && opener !== document.body && (!active || active === document.body || el?.contains(active))) opener.focus();
    };
  }, []);
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role={role}
        aria-label={label}
        className="fixed z-50 rounded-xl border border-line bg-ink-2 shadow-2xl shadow-black/50"
        style={{ left: pos.x, top: pos.y, width: `min(${width}px, calc(100vw - 16px))` }}
      >
        {children}
      </div>
    </>
  );
}

/**
 * "Schedule ‘Post’ on Fri, 20 Nov at [10:00]". With `pickDate` (keyboard / "Schedule…" button / "Change
 * date & time") a date picker is shown as well.
 */
export default function SchedulePopover({
  pos,
  title,
  date,
  time,
  pickDate,
  minDate,
  timezone,
  busy,
  heading = "Schedule post",
  confirmLabel = "Schedule",
  onConfirm,
  onClose,
}: {
  pos: PopoverPos;
  title: string;
  date: string;
  time: string;
  pickDate: boolean;
  minDate: string;
  timezone: string;
  busy: boolean;
  heading?: string;
  confirmLabel?: string;
  onConfirm: (date: string, time: string) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(date);
  const [t, setT] = useState(time);

  return (
    <Floating pos={pos} label={`${heading}: ${title}`} onClose={onClose}>
      <form
        className="p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (d && t) onConfirm(d, t);
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-medium">
            <CalendarClock className="size-4 text-volt" /> {heading}
          </p>
          <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-1 grid size-7 place-items-center rounded-lg text-dim hover:text-paper">
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-dim">“{title}”</p>

        <div className="mt-3 space-y-3">
          {pickDate ? (
            <label className="block space-y-1">
              <span className="text-xs text-dim">Date</span>
              <input type="date" required min={minDate} value={d} onChange={(e) => setD(e.target.value)} className={inputCls} data-autofocus />
            </label>
          ) : (
            <p className="text-sm">
              on <span className="font-medium text-paper">{dayLabel(d, true)}</span>
            </p>
          )}
          <label className="block space-y-1">
            <span className="text-xs text-dim">Time ({timezone})</span>
            <input type="time" required value={t} onChange={(e) => setT(e.target.value)} className={inputCls} data-autofocus={pickDate ? undefined : true} />
          </label>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-dim">It goes live on the blog — and is sent to search engines — within 5 minutes of this time.</p>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-dim hover:text-paper">
            Cancel
          </button>
          <button disabled={busy || !d || !t} className="inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-60">
            {busy && <LoaderCircle className="size-4 animate-spin" />} {confirmLabel}
          </button>
        </div>
      </form>
    </Floating>
  );
}
