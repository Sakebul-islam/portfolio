"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { publishNow, reschedulePost, schedulePost, unschedulePost } from "@/app/admin/calendar-actions";
import type { AutoSlot, CalendarData, CalendarDraft, CalendarPost } from "@/lib/features/scheduling";
import { PostChip, SlotChip } from "./Chips";
import DraftList from "./DraftList";
import PostMenu from "./PostMenu";
import SchedulePopover, { placeNear, type PopoverPos } from "./SchedulePopover";
import { WEEKDAYS, addDays, dayLabel, dayOfMonth, defaultTime, monthLabel, time12 } from "./time";

type Drag = { id: string; kind: "draft" | "scheduled"; title: string; date?: string };
type Pop = { id: string; title: string; date: string; time: string; pickDate: boolean; change: boolean; pos: PopoverPos };
type Menu = { post: CalendarPost; pos: PopoverPos };
type Result = { ok?: boolean; error?: string };

const navBtn = "grid size-9 place-items-center rounded-lg border border-line text-dim transition hover:border-paper/25 hover:text-paper";

export default function CalendarBoard({ data }: { data: CalendarData }) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);

  const byDay = useMemo(() => {
    const m = new Map<string, { posts: CalendarPost[]; slots: AutoSlot[] }>();
    const get = (d: string) => m.get(d) ?? (m.set(d, { posts: [], slots: [] }), m.get(d)!);
    for (const p of data.posts) get(p.date).posts.push(p);
    for (const s of data.slots) get(s.date).slots.push(s);
    return m;
  }, [data.posts, data.slots]);

  const isPast = (d: string) => d < data.today;
  const inMonth = (d: string) => d.startsWith(data.month);
  const scheduledCount = data.posts.filter((p) => p.status === "scheduled").length;

  async function act(fn: () => Promise<Result>, success: string) {
    setBusy(true);
    try {
      const r = await fn();
      if (r.error) {
        toast.error(r.error);
        return false;
      }
      toast.success(success);
      startTransition(() => router.refresh());
      return true;
    } catch {
      toast.error("Something went wrong — please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  /* ───────── drag & drop ───────── */

  function startDrag(e: React.DragEvent, d: Drag) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", d.title); // Firefox needs data to start a drag
    setDrag(d);
    setMenu(null);
  }
  const endDrag = () => {
    setDrag(null);
    setOver(null);
  };

  function drop(e: React.DragEvent, date: string) {
    e.preventDefault();
    const d = drag;
    endDrag();
    if (!d || isPast(date)) return;
    if (d.kind === "draft") {
      const time = defaultTime(date, data.publishTime, data.timezone);
      if (!time) return void toast.error("Today is almost over — pick a later day.");
      setPop({ id: d.id, title: d.title, date, time, pickDate: false, change: false, pos: placeNear(e.clientX, e.clientY) });
    } else if (d.date !== date) {
      void act(() => reschedulePost(d.id, date), `Moved to ${dayLabel(date)}`);
    }
  }

  const dropProps = (date: string) =>
    isPast(date)
      ? {}
      : {
          onDragOver: (e: React.DragEvent) => {
            if (!drag) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          },
          onDragEnter: () => drag && setOver(date),
          onDragLeave: (e: React.DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === date ? null : o));
          },
          onDrop: (e: React.DragEvent) => drop(e, date),
        };

  /* ───────── opening the popover / menu ───────── */

  function scheduleDraft(d: CalendarDraft, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const todayTime = defaultTime(data.today, data.publishTime, data.timezone);
    const date = todayTime === data.publishTime ? data.today : addDays(data.today, 1);
    setPop({ id: d.id, title: d.title, date, time: data.publishTime, pickDate: true, change: false, pos: placeNear(r.left, r.bottom + 6, 300, 360) });
  }

  function openMenu(p: CalendarPost, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    setMenu({ post: p, pos: placeNear(r.left, r.bottom + 4, 240, 230) });
  }

  const chip = (p: CalendarPost, large = false) => (
    <PostChip
      key={p.id}
      post={p}
      large={large}
      dragging={drag?.id === p.id}
      onDragStart={(e) => startDrag(e, { id: p.id, kind: "scheduled", title: p.title, date: p.date })}
      onDragEnd={endDrag}
      onOpen={(el) => openMenu(p, el)}
    />
  );

  const agendaDays = data.days.filter((d) => inMonth(d) && (byDay.has(d) || d === data.today));

  return (
    <div className="grid gap-6 pb-16 xl:grid-cols-[minmax(0,1fr)_290px]">
      <div className="min-w-0 space-y-4">
        {/* ───────── Toolbar ───────── */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <Link href={`/admin/calendar?m=${data.prev}`} aria-label="Previous month" className={navBtn}>
              <ChevronLeft className="size-4" />
            </Link>
            <Link href={`/admin/calendar?m=${data.next}`} aria-label="Next month" className={navBtn}>
              <ChevronRight className="size-4" />
            </Link>
            <Link href="/admin/calendar" className="h-9 rounded-lg border border-line px-3 text-sm leading-9 text-dim transition hover:border-paper/25 hover:text-paper">
              Today
            </Link>
          </div>
          <h2 className="text-lg font-medium tracking-tight" aria-live="polite">
            {monthLabel(data.month)}
          </h2>
          {(refreshing || busy) && <LoaderCircle className="size-4 animate-spin text-dim" aria-label="Updating" />}
          <p className="ml-auto text-xs text-dim">
            {scheduledCount > 0 && <span className="mr-3 text-volt">{scheduledCount} scheduled</span>}
            Times in {data.timezone}
          </p>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-dim">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-volt/60" /> Published
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-volt" /> Scheduled
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-dashed border-iris" /> Auto-post{!data.autoblogOn && " (auto-blog is off)"}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full ring-2 ring-volt/70" /> Today
          </span>
        </div>

        {/* ───────── Month grid (desktop) ───────── */}
        <div className="hidden overflow-hidden rounded-2xl border border-line lg:block">
          <div className="grid grid-cols-7 border-b border-line bg-ink-2 text-center text-[11px] font-medium tracking-wide text-dim uppercase">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-2">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px bg-line">
            {data.days.map((d) => {
              const items = byDay.get(d);
              const past = isPast(d);
              const today = d === data.today;
              const droppable = drag && !past;
              return (
                <div
                  key={d}
                  {...dropProps(d)}
                  aria-label={dayLabel(d, true)}
                  className={`relative flex min-h-28 flex-col gap-1 p-1.5 transition ${inMonth(d) ? "bg-ink" : "bg-ink/60"} ${past ? "opacity-70" : ""} ${
                    over === d ? "bg-volt/[0.07] ring-2 ring-volt/60 ring-inset" : droppable ? "ring-1 ring-volt/20 ring-inset" : ""
                  }`}
                >
                  <div className="flex items-center justify-between px-0.5">
                    <span
                      className={`grid size-6 place-items-center rounded-full font-mono text-xs ${
                        today ? "bg-volt font-semibold text-ink" : inMonth(d) ? "text-paper/80" : "text-dim/50"
                      }`}
                    >
                      {dayOfMonth(d)}
                    </span>
                    {today && <span className="text-[10px] font-medium tracking-wide text-volt uppercase">Today</span>}
                  </div>
                  {items?.posts.map((p) => chip(p))}
                  {items?.slots.map((s) => <SlotChip key={s.date} slot={s} />)}
                </div>
              );
            })}
          </div>
        </div>

        {/* ───────── Agenda (mobile / tablet) ───────── */}
        <div className="space-y-3 lg:hidden">
          {agendaDays.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-dim">Nothing on the calendar this month.</p>
          ) : (
            agendaDays.map((d) => {
              const items = byDay.get(d);
              return (
                <section key={d} aria-label={dayLabel(d, true)} className={`rounded-xl border bg-ink-2 p-3 ${d === data.today ? "border-volt/50" : "border-line"}`}>
                  <p className="mb-2 flex items-center gap-2 text-sm font-medium">
                    {dayLabel(d)}
                    {d === data.today && <span className="rounded-full bg-volt px-2 py-px text-[10px] font-semibold text-ink uppercase">Today</span>}
                  </p>
                  <div className="space-y-1.5">
                    {items?.posts.map((p) => chip(p, true))}
                    {items?.slots.map((s) => <SlotChip key={s.date} slot={s} large />)}
                    {!items && <p className="text-xs text-dim">Nothing planned.</p>}
                  </div>
                </section>
              );
            })
          )}
        </div>
      </div>

      {/* ───────── Drafts ───────── */}
      <div className="min-w-0 xl:sticky xl:top-6 xl:self-start">
        <DraftList
          drafts={data.drafts}
          draggingId={drag?.kind === "draft" ? drag.id : null}
          onDragStart={(d, e) => startDrag(e, { id: d.id, kind: "draft", title: d.title })}
          onDragEnd={endDrag}
          onSchedule={scheduleDraft}
        />
      </div>

      {pop && (
        <SchedulePopover
          key={`${pop.id}-${pop.date}`}
          pos={pop.pos}
          title={pop.title}
          date={pop.date}
          time={pop.time}
          pickDate={pop.pickDate}
          minDate={data.today}
          timezone={data.timezone}
          busy={busy}
          heading={pop.change ? "Change date & time" : "Schedule post"}
          confirmLabel={pop.change ? "Save" : "Schedule"}
          onClose={() => setPop(null)}
          onConfirm={async (date, time) => {
            const ok = await act(() => schedulePost(pop.id, date, time), `${pop.change ? "Moved" : "Scheduled"} for ${dayLabel(date)} at ${time12(time)}`);
            if (ok) setPop(null);
          }}
        />
      )}

      {menu && (
        <PostMenu
          post={menu.post}
          pos={menu.pos}
          busy={busy}
          onClose={() => setMenu(null)}
          onPublishNow={async () => {
            if (await act(() => publishNow(menu.post.id), "Published — it's live now")) setMenu(null);
          }}
          onUnschedule={async () => {
            if (await act(() => unschedulePost(menu.post.id), "Moved back to drafts")) setMenu(null);
          }}
          onChange={() => {
            const { post, pos } = menu;
            setMenu(null);
            setPop({ id: post.id, title: post.title, date: post.date, time: post.time, pickDate: true, change: true, pos: placeNear(pos.x, pos.y, 300, 360) });
          }}
        />
      )}
    </div>
  );
}
