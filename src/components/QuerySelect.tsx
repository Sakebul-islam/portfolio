"use client";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Briefcase, Check, ChevronDown, Code2, HandHeart, HelpCircle, MessageCircle } from "lucide-react";
import { QUERY_TYPES, type QueryType } from "@/lib/query-types";

const ICONS: Record<QueryType, React.ComponentType<{ className?: string }>> = {
  job: Briefcase,
  freelance: Code2,
  collab: HandHeart,
  question: HelpCircle,
  general: MessageCircle,
};

/**
 * Custom, accessible dropdown (button + listbox) for the contact form's query type.
 * Keyboard: ↑/↓ move, Home/End jump, Enter/Space select, Esc closes, typing a letter jumps to it.
 * Writes the value into a hidden input so it posts with the form.
 */
export default function QuerySelect({ name = "type", value, onChange }: { name?: string; value: QueryType; onChange: (v: QueryType) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => QUERY_TYPES.findIndex((q) => q.value === value));
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = QUERY_TYPES.find((q) => q.value === value) ?? QUERY_TYPES[0];
  const CurrentIcon = ICONS[current.value];

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  const choose = (i: number) => {
    onChange(QUERY_TYPES[i].value);
    setOpen(false);
    button.current?.focus();
  };

  const openList = () => {
    setActive(Math.max(0, QUERY_TYPES.findIndex((q) => q.value === value)));
    setOpen(true);
  };

  const onListKey = (e: React.KeyboardEvent) => {
    const last = QUERY_TYPES.length - 1;
    if (e.key === "ArrowDown") setActive((a) => Math.min(last, a + 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Enter" || e.key === " ") choose(active);
    else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
      if (e.key === "Escape") button.current?.focus();
      return;
    } else if (e.key.length === 1) {
      const i = QUERY_TYPES.findIndex((q) => q.label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i >= 0) setActive(i);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={root} className="relative">
      <input type="hidden" name={name} value={value} />
      <button
        ref={button}
        type="button"
        id={`${id}-button`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => {
          if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
            e.preventDefault();
            openList();
          }
        }}
        className={`flex h-11 w-full items-center gap-3 rounded-md border bg-ink px-3 text-left text-sm transition ${
          open ? "border-volt/60" : "border-line hover:border-paper/25"
        }`}
      >
        <span className="grid size-6 shrink-0 place-items-center rounded bg-volt/10 text-volt">
          <CurrentIcon className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1 truncate">{current.label}</span>
        <ChevronDown className={`size-4 shrink-0 text-dim transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={`${id}-button`}
            aria-activedescendant={`${id}-opt-${active}`}
            onKeyDown={onListKey}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            style={{ transformOrigin: "top" }}
            className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-md border border-line bg-ink-2 p-1 shadow-[0_20px_50px_-15px_rgba(0,0,0,.9)] outline-none"
          >
            {QUERY_TYPES.map((q, i) => {
              const Icon = ICONS[q.value];
              const selected = q.value === value;
              return (
                <li
                  key={q.value}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={selected}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                  className={`flex cursor-pointer items-center gap-3 rounded px-2.5 py-2 transition-colors ${i === active ? "bg-white/[0.06]" : ""}`}
                >
                  <span className={`grid size-7 shrink-0 place-items-center rounded ${selected ? "bg-volt text-ink" : "bg-ink-3 text-dim"}`}>
                    <Icon className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block text-sm">{q.label}</span>
                    <span className="block truncate text-xs text-dim">{q.hint}</span>
                  </span>
                  {selected && <Check className="size-4 shrink-0 text-volt" />}
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
