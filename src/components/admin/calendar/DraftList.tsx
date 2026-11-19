"use client";
import Link from "next/link";
import { CalendarPlus, FileText, GripVertical, PenLine } from "lucide-react";
import type { CalendarDraft } from "@/lib/features/scheduling";

/** Drafts sidebar: drag a draft onto a day, or use “Schedule…” (keyboard / touch friendly). */
export default function DraftList({
  drafts,
  draggingId,
  onDragStart,
  onDragEnd,
  onSchedule,
}: {
  drafts: CalendarDraft[];
  draggingId: string | null;
  onDragStart: (d: CalendarDraft, e: React.DragEvent) => void;
  onDragEnd: () => void;
  onSchedule: (d: CalendarDraft, el: HTMLElement) => void;
}) {
  return (
    <section aria-labelledby="drafts-heading" className="rounded-2xl border border-line bg-ink-2 p-4">
      <h2 id="drafts-heading" className="flex items-center gap-2 text-sm font-medium">
        <FileText className="size-4 text-iris" /> Drafts <span className="font-mono text-xs text-dim">{drafts.length}</span>
      </h2>
      <p className="mt-1 text-xs text-dim">Drag a draft onto a future day to schedule it.</p>

      {drafts.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-line p-4 text-center text-xs text-dim">
          No drafts.{" "}
          <Link href="/admin/posts/new" className="text-volt">
            Write one →
          </Link>
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {drafts.map((d) => (
            <li
              key={d.id}
              draggable
              onDragStart={(e) => onDragStart(d, e)}
              onDragEnd={onDragEnd}
              className={`group flex items-center gap-2 rounded-lg border border-line bg-ink/60 py-2 pr-1.5 pl-2 transition hover:border-iris/40 ${
                draggingId === d.id ? "opacity-50" : ""
              } cursor-grab active:cursor-grabbing`}
            >
              <GripVertical className="size-4 shrink-0 text-dim/60 group-hover:text-dim" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm" title={d.title}>
                {d.title}
              </span>
              <button
                type="button"
                onClick={(e) => onSchedule(d, e.currentTarget)}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-dim transition hover:bg-ink-3 hover:text-paper"
              >
                <CalendarPlus className="size-3.5" /> Schedule…
                <span className="sr-only"> “{d.title}”</span>
              </button>
              <Link
                href={`/admin/posts/${d.id}`}
                draggable={false}
                aria-label={`Edit “${d.title}”`}
                className="grid size-7 shrink-0 place-items-center rounded-md text-dim transition hover:bg-ink-3 hover:text-paper"
              >
                <PenLine className="size-3.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
