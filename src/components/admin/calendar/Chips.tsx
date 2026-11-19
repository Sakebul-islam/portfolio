"use client";
import Link from "next/link";
import { Bot, Clock } from "lucide-react";
import type { AutoSlot, CalendarPost } from "@/lib/features/scheduling";
import { time12 } from "./time";

const sizeCls = (large: boolean) => (large ? "px-3 py-2 text-sm" : "px-1.5 py-1 text-[11px]");
const iconCls = (large: boolean) => `${large ? "size-3.5" : "size-3"} shrink-0`;

/** Published post (solid volt, links to the editor) or scheduled post (outlined, draggable, opens a menu). */
export function PostChip({
  post,
  large = false,
  dragging = false,
  onDragStart,
  onDragEnd,
  onOpen,
}: {
  post: CalendarPost;
  large?: boolean;
  dragging?: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onOpen: (el: HTMLElement) => void;
}) {
  if (post.status === "published")
    return (
      <Link
        href={`/admin/posts/${post.id}`}
        title={`${post.title} — published ${time12(post.time)}`}
        className={`flex items-center gap-1.5 rounded-md bg-volt/15 font-medium text-volt transition hover:bg-volt/25 ${sizeCls(large)}`}
      >
        <span className="truncate">{post.title}</span>
      </Link>
    );
  return (
    <button
      type="button"
      draggable={!large}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={(e) => onOpen(e.currentTarget)}
      aria-haspopup="menu"
      title={`${post.title} — scheduled ${time12(post.time)}${large ? "" : " (drag to move, click for options)"}`}
      className={`flex w-full items-center gap-1.5 rounded-md border border-volt/50 text-left text-volt transition hover:bg-volt/10 ${sizeCls(large)} ${
        large ? "" : "cursor-grab active:cursor-grabbing"
      } ${dragging ? "opacity-50" : ""}`}
    >
      <Clock className={iconCls(large)} aria-hidden />
      <span className="shrink-0 font-mono">{time12(post.time)}</span>
      <span className="truncate text-paper/90">{post.title}</span>
      <span className="sr-only"> (scheduled — open options)</span>
    </button>
  );
}

/** Upcoming auto-blog slot (dashed iris). */
export function SlotChip({ slot, large = false }: { slot: AutoSlot; large?: boolean }) {
  return (
    <Link
      href="/admin/autoblog"
      title={`The auto-blog will publish a post at ${time12(slot.time)}`}
      className={`flex items-center gap-1.5 rounded-md border border-dashed border-iris/50 text-iris transition hover:bg-iris/10 ${sizeCls(large)}`}
    >
      <Bot className={iconCls(large)} aria-hidden />
      <span className="truncate">Auto-post · {time12(slot.time)}</span>
    </Link>
  );
}
