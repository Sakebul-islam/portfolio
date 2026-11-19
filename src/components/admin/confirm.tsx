"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Info, Send, Trash2, type LucideIcon } from "lucide-react";

/**
 * In-app confirmation modal (replaces the browser's confirm() pop-up).
 *
 *   if (!(await confirmDialog({ title: "Delete this post?", message: "This can't be undone.", tone: "danger" }))) return;
 *
 * <ConfirmHost /> is mounted once in the admin layout.
 */
export type ConfirmOptions = {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger = red (delete / remove), primary = lime (send / publish), neutral = plain. */
  tone?: "danger" | "primary" | "neutral";
  icon?: "delete" | "send" | "warning" | "info";
};

type Pending = { options: ConfirmOptions; resolve: (ok: boolean) => void };
let open: ((p: Pending) => void) | null = null;

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (open) open({ options, resolve });
    // Fallback if the host isn't mounted (shouldn't happen in the admin).
    else resolve(window.confirm([options.title, typeof options.message === "string" ? options.message : ""].filter(Boolean).join("\n\n")));
  });
}

const ICONS: Record<NonNullable<ConfirmOptions["icon"]>, LucideIcon> = { delete: Trash2, send: Send, warning: AlertTriangle, info: Info };

export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [mounted, setMounted] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 0);
    open = (p) => {
      returnFocus.current = document.activeElement as HTMLElement | null;
      setPending((cur) => {
        cur?.resolve(false); // a new question cancels an unanswered one
        return p;
      });
    };
    return () => {
      clearTimeout(t);
      open = null;
    };
  }, []);

  const close = (ok: boolean) => {
    setPending((cur) => {
      cur?.resolve(ok);
      return null;
    });
    setTimeout(() => returnFocus.current?.focus?.(), 0);
  };

  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => confirmRef.current?.focus(), 30);
    // Capture phase + stop: Esc closes only this dialog, never a drawer/modal underneath it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey, true);
      document.documentElement.style.overflow = prevOverflow;
    };
  }, [pending]);

  if (!mounted) return null;
  const o = pending?.options;
  const tone = o?.tone ?? "primary";
  const Icon = ICONS[o?.icon ?? (tone === "danger" ? "delete" : tone === "primary" ? "send" : "info")];
  const iconStyle = tone === "danger" ? "bg-red-400/10 text-red-300 ring-red-400/25" : tone === "primary" ? "bg-volt/10 text-volt ring-volt/25" : "bg-ink-3 text-paper ring-line";
  const confirmStyle =
    tone === "danger"
      ? "bg-red-500 text-white hover:bg-red-400 focus-visible:ring-red-300"
      : tone === "primary"
        ? "bg-volt text-ink hover:brightness-95 focus-visible:ring-volt"
        : "bg-paper text-ink hover:bg-paper/90 focus-visible:ring-paper";

  return createPortal(
    <AnimatePresence>
      {pending && o && (
        <motion.div
          key="confirm"
          className="fixed inset-0 z-[300] grid place-items-center bg-ink/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onMouseDown={(e) => e.target === e.currentTarget && close(false)}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={o.message ? descId : undefined}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-line bg-ink-2 shadow-2xl shadow-black/50"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onKeyDown={(e) => {
              // Keep Tab inside the dialog.
              if (e.key !== "Tab") return;
              const els = [...e.currentTarget.querySelectorAll<HTMLElement>("button")];
              const i = els.indexOf(document.activeElement as HTMLElement);
              if (e.shiftKey && i <= 0) {
                e.preventDefault();
                els[els.length - 1]?.focus();
              } else if (!e.shiftKey && i === els.length - 1) {
                e.preventDefault();
                els[0]?.focus();
              }
            }}
          >
            <div className="flex gap-4 p-6">
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl ring-1 ${iconStyle}`}>
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 pt-0.5">
                <h2 id={titleId} className="text-base font-medium text-pretty">
                  {o.title}
                </h2>
                {o.message && (
                  <div id={descId} className="mt-2 text-sm leading-relaxed text-dim text-pretty">
                    {o.message}
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-line bg-ink/40 px-6 py-4">
              <button type="button" onClick={() => close(false)} className="h-10 rounded-lg border border-line px-4 text-sm text-dim transition hover:border-paper/30 hover:text-paper">
                {o.cancelLabel ?? "Cancel"}
              </button>
              <button
                ref={confirmRef}
                type="button"
                onClick={() => close(true)}
                className={`h-10 rounded-lg px-4 text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-2 focus-visible:outline-none ${confirmStyle}`}
              >
                {o.confirmLabel ?? (tone === "danger" ? "Delete" : "Confirm")}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
