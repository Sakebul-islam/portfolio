"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "motion/react";
import toast from "react-hot-toast";
import { AlarmClock, Inbox, Search, StickyNote, Trophy, X } from "lucide-react";
import { deleteLead, setLeadRead, setLeadStage } from "@/app/admin/leads-actions";
import { queryLabel } from "@/lib/query-types";
import LeadDrawer from "./LeadDrawer";
import { BADGE, STAGES, ago, followUpState, followUpText, isOpenStage, leadFollowUpState, stageLabel, type Lead, type Stage } from "./shared";

type Props = { leads: Lead[]; serverNow: number; initialOpenId: string | null; aiReady: boolean };

/** Open stages with a follow-up come first (soonest first), then newest. */
function byPriority(a: Lead, b: Lead) {
  const fa = a.followUpAt && isOpenStage(a.stage) ? Date.parse(a.followUpAt) : Infinity;
  const fb = b.followUpAt && isOpenStage(b.stage) ? Date.parse(b.followUpAt) : Infinity;
  if (fa !== fb) return fa - fb;
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

export default function LeadsBoard({ leads, serverNow, initialOpenId, aiReady }: Props) {
  const router = useRouter();
  const hintId = useId();
  // A lead opened from a reminder link counts as read straight away.
  const [items, setItems] = useState(() => leads.map((l) => (l.id === initialOpenId ? { ...l, read: true } : l)));
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [query, setQuery] = useState("");
  const [announce, setAnnounce] = useState("");
  const [now, setNow] = useState(serverNow); // same value on server + first client render (no hydration mismatch)
  const [busy, start] = useTransition();
  const focusAfter = useRef<string | null>(null);

  // When the server sends a fresh list (after an action revalidates), adopt it — but only once no board
  // action is in flight, so quick consecutive drags don't flicker back to a half-updated list.
  const [prev, setPrev] = useState(leads);
  if (prev !== leads && !busy) {
    setPrev(leads);
    setItems(leads);
  }

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(i);
  }, []);

  // Reminder deep link (?lead=…): persist the "read" flag once.
  const initialUnread = useRef(Boolean(initialOpenId && leads.find((l) => l.id === initialOpenId && !l.read)));
  useEffect(() => {
    if (initialOpenId && initialUnread.current) {
      initialUnread.current = false;
      setLeadRead(initialOpenId, true).then(() => router.refresh());
    }
  }, [initialOpenId, router]);

  // Keep keyboard focus on a card after it moves to another column / after the drawer closes.
  useEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    focusAfter.current = null;
    document.querySelector<HTMLElement>(`[data-lead-id="${id}"]`)?.focus();
  });

  const stats = useMemo(() => {
    const open = items.filter((l) => isOpenStage(l.stage));
    const won = items.filter((l) => l.stage === "won").length;
    const lost = items.filter((l) => l.stage === "lost").length;
    const due = open.filter((l) => followUpState(l.followUpAt, now) === "overdue").length;
    const today = open.filter((l) => followUpState(l.followUpAt, now) === "today").length;
    return { open: open.length, won, lost, rate: won + lost ? Math.round((won / (won + lost)) * 100) : null, due, today };
  }, [items, now]);

  const columns = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = q
      ? items.filter((l) => [l.name, l.email, l.message, l.notes, queryLabel(l.type)].some((f) => f.toLowerCase().includes(q)))
      : items;
    return STAGES.map((s) => ({ ...s, leads: visible.filter((l) => l.stage === s.id).sort(byPriority) }));
  }, [items, query]);

  const current = items.find((l) => l.id === openId) ?? null;
  const patch = (id: string, p: Partial<Lead>) => setItems((all) => all.map((l) => (l.id === id ? { ...l, ...p } : l)));

  function open(id: string) {
    setOpenId(id);
    const lead = items.find((l) => l.id === id);
    if (lead && !lead.read) {
      patch(id, { read: true });
      start(async () => {
        await setLeadRead(id, true);
        router.refresh(); // sidebar unread badge
      });
    }
  }

  function close() {
    focusAfter.current = openId;
    setOpenId(null);
  }

  function move(id: string, stage: Stage, opts: { keepFocus?: boolean } = {}) {
    const lead = items.find((l) => l.id === id);
    if (!lead || lead.stage === stage) return;
    const from = lead.stage;
    patch(id, { stage });
    if (opts.keepFocus) focusAfter.current = id;
    setAnnounce(`${lead.name} moved to ${stageLabel(stage)}.`);
    start(async () => {
      const r = await setLeadStage(id, stage);
      if (r.ok) toast.success(stage === "won" ? `${lead.name} marked as won — nice!` : `Moved to ${stageLabel(stage)}`);
      else {
        patch(id, { stage: from });
        toast.error(r.error ?? "Couldn't move the lead");
      }
    });
  }

  async function remove(id: string) {
    const lead = items.find((l) => l.id === id);
    if (!lead) return;
    const ok = await confirmDialog({
      title: `Delete the lead from ${lead.name}?`,
      message: "The message is removed from your inbox too. This can't be undone.",
      tone: "danger",
    });
    if (!ok) return;
    setOpenId(null);
    setItems((all) => all.filter((l) => l.id !== id));
    start(async () => {
      const r = await deleteLead(id);
      if (r.ok) toast.success("Lead deleted");
      else toast.error(r.error ?? "Couldn't delete");
      router.refresh();
    });
  }

  const stat = "rounded-xl border border-line bg-ink-2 px-4 py-3";

  return (
    <>
      {/* stats */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className={stat}>
          <p className="text-xs text-dim">Open leads</p>
          <p className="mt-1 text-2xl font-medium tabular-nums">{stats.open}</p>
        </div>
        <div className={stat}>
          <p className="flex items-center gap-1.5 text-xs text-dim">
            <Trophy className="size-3.5 text-volt" /> Won
          </p>
          <p className="mt-1 text-2xl font-medium text-volt tabular-nums">{stats.won}</p>
        </div>
        <div className={stat}>
          <p className="text-xs text-dim">Lost</p>
          <p className="mt-1 text-2xl font-medium tabular-nums">{stats.lost}</p>
        </div>
        <div className={stat}>
          <p className="text-xs text-dim">Win rate</p>
          <p className="mt-1 text-2xl font-medium tabular-nums">{stats.rate === null ? "—" : `${stats.rate}%`}</p>
          <p className="text-[0.7rem] text-dim">won ÷ (won + lost)</p>
        </div>
        <div className={`${stat} ${stats.due ? "border-red-400/40 bg-red-400/[0.06]" : ""} col-span-2 sm:col-span-1`}>
          <p className="flex items-center gap-1.5 text-xs text-dim">
            <AlarmClock className={`size-3.5 ${stats.due ? "text-red-300" : ""}`} /> Follow-ups due
          </p>
          <p className={`mt-1 text-2xl font-medium tabular-nums ${stats.due ? "text-red-300" : ""}`}>{stats.due}</p>
          {stats.today > 0 && <p className="text-[0.7rem] text-amber-200">+{stats.today} later today</p>}
        </div>
      </div>

      {/* search */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="relative block w-full max-w-xs">
          <span className="sr-only">Search leads</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dim" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, message, notes…"
            className="h-10 w-full rounded-lg border border-line bg-ink pr-9 pl-9 text-sm outline-none placeholder:text-dim/70 focus:border-volt/60"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded text-dim hover:text-paper"
            >
              <X className="size-3.5" />
            </button>
          )}
        </label>
        <p id={hintId} className="text-xs text-dim">
          Drag cards between columns · or focus a card and press <kbd className="font-mono">Alt</kbd> + <kbd className="font-mono">←</kbd>/
          <kbd className="font-mono">→</kbd>
        </p>
      </div>

      {items.length === 0 ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-line p-14 text-center text-dim">
          <Inbox className="mb-3 size-8" />
          No leads yet. Every message from your contact form shows up here.
        </div>
      ) : (
        <div className="-mx-1 grid snap-x auto-cols-[minmax(250px,1fr)] grid-flow-col gap-3 overflow-x-auto px-1 pb-4 [scrollbar-width:thin]">
          {columns.map((col) => {
            const isOver = over === col.id && dragId !== null && items.find((l) => l.id === dragId)?.stage !== col.id;
            return (
              <section
                key={col.id}
                aria-label={`${col.label} (${col.leads.length})`}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (over !== col.id) setOver(col.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === col.id ? null : o));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = dragId ?? e.dataTransfer.getData("text/plain");
                  setOver(null);
                  setDragId(null);
                  if (id) move(id, col.id);
                }}
                className={`flex min-h-[320px] snap-start flex-col rounded-2xl border bg-ink-2/60 p-2.5 transition-colors ${
                  isOver ? "border-volt/50 bg-volt/[0.04]" : "border-line"
                }`}
              >
                <header className="flex items-center justify-between px-1.5 pt-1 pb-3">
                  <h2 className="flex items-center gap-2 text-sm font-medium">
                    <span aria-hidden className={`size-2 rounded-full ${col.dot}`} />
                    {col.label}
                  </h2>
                  <span className="rounded-full border border-line px-2 py-px font-mono text-[0.7rem] text-dim tabular-nums">{col.leads.length}</span>
                </header>

                <ul className="flex flex-1 flex-col gap-2">
                  {col.leads.map((lead) => (
                    <li key={lead.id}>
                      <LeadCard
                        lead={lead}
                        now={now}
                        hintId={hintId}
                        dragging={dragId === lead.id}
                        onOpen={() => open(lead.id)}
                        onDragStart={() => setDragId(lead.id)}
                        onDragEnd={() => {
                          setDragId(null);
                          setOver(null);
                        }}
                        onStep={(dir) => {
                          const i = STAGES.findIndex((s) => s.id === lead.stage);
                          const next = STAGES[i + dir];
                          if (next) move(lead.id, next.id, { keepFocus: true });
                        }}
                      />
                    </li>
                  ))}
                  {col.leads.length === 0 && (
                    <li
                      className={`grid flex-1 place-items-center rounded-xl border border-dashed p-6 text-center text-xs text-dim ${
                        isOver ? "border-volt/50" : "border-line"
                      }`}
                    >
                      {query ? "No matches" : "Drop a lead here"}
                    </li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>

      <AnimatePresence>
        {current && (
          <LeadDrawer
            key={current.id}
            lead={current}
            now={now}
            aiReady={aiReady}
            onClose={close}
            onMove={(stage) => move(current.id, stage)}
            onPatch={(p) => patch(current.id, p)}
            onDelete={() => remove(current.id)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

/* ───────── card ───────── */

function LeadCard({
  lead,
  now,
  hintId,
  dragging,
  onOpen,
  onDragStart,
  onDragEnd,
  onStep,
}: {
  lead: Lead;
  now: number;
  hintId: string;
  dragging: boolean;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onStep: (dir: 1 | -1) => void;
}) {
  const fu = followUpText(lead, now);
  const state = leadFollowUpState(lead, now);
  const label = [lead.name, queryLabel(lead.type), !lead.read && "unread", fu && `follow-up ${fu}`, ago(lead.createdAt, now)].filter(Boolean).join(", ");

  return (
    // A div (not <button>) so dragging works in every browser; keyboard + screen readers get role="button".
    <div
      role="button"
      tabIndex={0}
      draggable
      data-lead-id={lead.id}
      aria-label={label}
      aria-describedby={hintId}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
          e.preventDefault();
          onStep(e.key === "ArrowRight" ? 1 : -1);
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", lead.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={`group block cursor-grab rounded-xl border bg-ink p-3.5 text-left transition outline-none select-none hover:border-paper/25 focus-visible:border-volt/70 focus-visible:ring-2 focus-visible:ring-volt/30 active:cursor-grabbing ${
        lead.read ? "border-line" : "border-volt/25 bg-volt/[0.03]"
      } ${dragging ? "opacity-40" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2">
          {!lead.read && <span aria-hidden className="size-2 shrink-0 rounded-full bg-volt" />}
          <span className={`truncate text-sm ${lead.read ? "font-medium" : "font-semibold"}`}>{lead.name}</span>
        </p>
        <span className="shrink-0 text-[0.7rem] text-dim">{ago(lead.createdAt, now)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="rounded border border-volt/30 bg-volt/10 px-1.5 py-px text-[0.65rem] text-volt">{queryLabel(lead.type)}</span>
        {state && (
          <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-px text-[0.65rem] ${BADGE[state]}`}>
            <AlarmClock aria-hidden className="size-3" /> {fu}
          </span>
        )}
        {lead.notes.trim() && <StickyNote aria-hidden className="size-3.5 text-dim" />}
      </div>
      <p className="mt-2 line-clamp-2 text-xs leading-relaxed break-words text-dim">{lead.message}</p>
    </div>
  );
}
