"use client";
import Link from "next/link";
import { CalendarClock, PenLine, Send, Undo2 } from "lucide-react";
import type { CalendarPost } from "@/lib/features/scheduling";
import { Floating, type PopoverPos } from "./SchedulePopover";
import { dayLabel, time12 } from "./time";

const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-paper/90 transition hover:bg-ink-3 hover:text-paper focus-visible:bg-ink-3 focus-visible:outline-none disabled:opacity-50";

/** Menu for a scheduled post chip: publish now, change date & time, unschedule, edit. */
export default function PostMenu({
  post,
  pos,
  busy,
  onPublishNow,
  onChange,
  onUnschedule,
  onClose,
}: {
  post: CalendarPost;
  pos: PopoverPos;
  busy: boolean;
  onPublishNow: () => void;
  onChange: () => void;
  onUnschedule: () => void;
  onClose: () => void;
}) {
  // Arrow keys move between items (menu pattern).
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <Floating pos={pos} label={`Actions for ${post.title}`} onClose={onClose} width={240} role="menu">
      <div className="p-1.5" onKeyDown={onKeyDown}>
        <div className="px-3 pt-1.5 pb-2">
          <p className="line-clamp-2 text-xs font-medium">{post.title}</p>
          <p className="mt-0.5 text-[11px] text-dim">
            Scheduled · {dayLabel(post.date)}, {time12(post.time)}
          </p>
        </div>
        <button data-autofocus type="button" role="menuitem" disabled={busy} onClick={onPublishNow} className={item}>
          <Send className="size-4 text-volt" /> Publish now
        </button>
        <button type="button" role="menuitem" disabled={busy} onClick={onChange} className={item}>
          <CalendarClock className="size-4" /> Change date & time…
        </button>
        <button type="button" role="menuitem" disabled={busy} onClick={onUnschedule} className={item}>
          <Undo2 className="size-4" /> Unschedule (back to draft)
        </button>
        <Link href={`/admin/posts/${post.id}`} role="menuitem" className={item}>
          <PenLine className="size-4" /> Edit
        </Link>
      </div>
    </Floating>
  );
}
