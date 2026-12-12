"use client";
import { confirmDialog } from "@/components/admin/confirm";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { motion } from "motion/react";
import toast from "react-hot-toast";
import { AlarmClock, CircleCheck, Copy, LoaderCircle, Mail, PenLine, RefreshCw, Save, Send, Trash2, X } from "lucide-react";
import { draftLeadReply, saveLeadNotes, setLeadFollowUp, type ReplyDraft } from "@/app/admin/leads-actions";
import { replyToMessage } from "@/app/admin/inbox-actions";
import { inputCls } from "@/components/admin/fields";
import SenderPicker, { useSenderChoice } from "@/components/admin/SenderPicker";
import type { MailSender } from "@/lib/mailer";
import { queryLabel } from "@/lib/query-types";
import {
  BADGE,
  STAGES,
  TZ,
  ago,
  dhakaAt,
  fmtDhaka,
  followUpText,
  fromDhakaInput,
  isStage,
  leadFollowUpState,
  toDhakaInput,
  type Lead,
  type Stage,
} from "./shared";

type Props = {
  lead: Lead;
  now: number;
  aiReady: boolean;
  senders: MailSender[];
  onClose: () => void;
  onMove: (stage: Stage) => void;
  onPatch: (p: Partial<Lead>) => void;
  onDelete: () => void;
};

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const label = "text-xs text-dim";
const ghostBtn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-dim transition hover:border-paper/30 hover:text-paper disabled:opacity-40";

const mailtoHref = (email: string, subject = "", body = "") =>
  `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy. Select the text and copy it manually"),
  );

export default function LeadDrawer({ lead, now, aiReady, senders, onClose, onMove, onPatch, onDelete }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Follow-up (edited as Dhaka wall-clock time). Re-sync when the saved value changes.
  const savedFu = lead.followUpAt ? toDhakaInput(lead.followUpAt) : "";
  const [fu, setFu] = useState(savedFu);
  const [fuPrev, setFuPrev] = useState(savedFu);
  if (fuPrev !== savedFu) {
    setFuPrev(savedFu);
    setFu(savedFu);
  }
  const [notes, setNotes] = useState(lead.notes);
  const [reply, setReply] = useState<ReplyDraft | null>(null);
  const [savingFu, startFu] = useTransition();
  const [savingNotes, startNotes] = useTransition();
  const [drafting, startDraft] = useTransition();
  const [sender, setVia] = useSenderChoice(senders);
  const [sending, setSending] = useState(false);
  const [sentFrom, setSentFrom] = useState("");
  const [unsaved, setUnsaved] = useState(false);

  const notesDirty = notes !== lead.notes;
  const fuState = leadFollowUpState(lead, now);

  const requestClose = async () => {
    if (
      notesDirty &&
      !(await confirmDialog({
        title: "Close without saving your notes?",
        message: "Your unsaved notes will be lost.",
        confirmLabel: "Discard notes",
        tone: "danger",
      }))
    )
      return;
    onClose();
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      requestClose();
      return;
    }
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  useEffect(() => {
    closeRef.current?.focus();
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", handler);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = overflow;
    };
  }, []);

  function saveFollowUp(iso: string | null) {
    const before = lead.followUpAt;
    onPatch({ followUpAt: iso });
    startFu(async () => {
      const r = await setLeadFollowUp(lead.id, iso);
      if (r.ok) toast.success(iso ? `Follow-up set for ${fmtDhaka(iso)} (Dhaka)` : "Follow-up cleared");
      else {
        onPatch({ followUpAt: before });
        toast.error(r.error ?? "Couldn't save the follow-up");
      }
    });
  }

  function saveNotes() {
    const value = notes;
    startNotes(async () => {
      const r = await saveLeadNotes(lead.id, value);
      if (r.ok) {
        onPatch({ notes: value });
        toast.success("Notes saved");
      } else toast.error(r.error ?? "Couldn't save notes");
    });
  }

  function draftReply() {
    startDraft(async () => {
      const r = await draftLeadReply(lead.id);
      if (r.draft) {
        setReply(r.draft);
        setSentFrom("");
      } else toast.error(r.error ?? "Couldn't draft a reply", { duration: 7000 });
    });
  }

  /** Emails the edited draft. It's also kept under this message in Inbox, and a new lead moves to Talking. */
  async function sendDraft() {
    if (!reply?.body.trim() || !sender || sending) return;
    const ok = await confirmDialog({
      title: `Send this reply to ${lead.name}?`,
      message: `It goes to ${lead.email} from ${sender.from}, with your signature added.`,
      confirmLabel: "Send reply",
      tone: "primary",
    });
    if (!ok) return;
    setSending(true);
    try {
      const r = await replyToMessage(lead.id, reply.body, sender.via, reply.subject);
      if ("error" in r) return void toast.error(r.error, { duration: 8000 });
      setReply(null);
      setSentFrom(r.reply.fromAddress);
      setUnsaved(Boolean(r.unsaved));
      onPatch({ read: true, ...(lead.stage === "new" && { stage: "talking" as const }) });
      toast.success(r.unsaved ? `Sent to ${lead.email}, but the copy couldn't be saved here` : `Reply sent to ${lead.email}`);
    } catch {
      toast.error("Couldn't confirm it was sent. Check your Sent mail before trying again.", { duration: 8000 });
    } finally {
      setSending(false);
    }
  }

  const quick: { label: string; title?: string; at: () => string | null }[] = [
    { label: "Tomorrow 10:00", at: () => dhakaAt(Date.now(), 1) },
    { label: "In 3 days", title: "3 days from today, 10:00", at: () => dhakaAt(Date.now(), 3) },
    { label: "Next week", title: "7 days from today, 10:00", at: () => dhakaAt(Date.now(), 7) },
  ];

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex justify-end bg-black/60"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-title"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        className="flex h-full w-full max-w-xl flex-col border-l border-line bg-ink-2 shadow-2xl"
      >
        {/* header */}
        <header className="flex items-start gap-4 border-b border-line p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink-3 text-base font-medium text-paper">{lead.name.charAt(0).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p id="lead-title" className="truncate font-medium">
              {lead.name}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-dim">
              <span className="rounded border border-line bg-ink-3 px-1.5 py-px text-xs font-normal text-dim">{queryLabel(lead.type)}</span>
              <span title={new Date(lead.createdAt).toLocaleString("en-US", { timeZone: TZ, dateStyle: "full", timeStyle: "short" })}>
                Received {ago(lead.createdAt, now)}
              </span>
            </div>
          </div>
          <button ref={closeRef} type="button" onClick={requestClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-lg text-dim hover:bg-ink-3 hover:text-paper">
            <X className="size-4" />
          </button>
        </header>

        <div data-lenis-prevent className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* contact + stage */}
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="min-w-0 space-y-1.5">
              <span className={label}>Email</span>
              <div className="flex items-center gap-2">
                <Link
                  href={`/admin/compose?to=${encodeURIComponent(lead.email)}&subject=${encodeURIComponent("Re: your message")}`}
                  title="Write an email from the admin"
                  className="truncate text-sm text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper"
                >
                  {lead.email}
                </Link>
                <button type="button" onClick={() => copy(lead.email, "Email")} aria-label="Copy email address" className="grid size-7 shrink-0 place-items-center rounded-md text-dim hover:bg-ink-3 hover:text-paper">
                  <Copy className="size-3.5" />
                </button>
              </div>
            </div>
            <label className="block space-y-1.5">
              <span className={`block ${label}`}>Stage</span>
              <select
                value={lead.stage}
                onChange={(e) => {
                  if (isStage(e.target.value)) onMove(e.target.value);
                }}
                className={`${inputCls} h-10 py-0 pr-8 sm:w-40`}
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* message */}
          <section className="space-y-1.5">
            <h3 className={label}>Message</h3>
            <div className="rounded-xl border border-line bg-ink p-4 text-sm leading-relaxed break-words whitespace-pre-wrap">{lead.message}</div>
          </section>

          {/* follow-up */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={`${label} flex items-center gap-1.5`}>
                <AlarmClock className="size-3.5" /> Follow-up <span className="font-normal text-dim">(Dhaka time)</span>
              </h3>
              {fuState && (
                <span className={`rounded border px-1.5 py-px text-[0.7rem] ${BADGE[fuState]}`}>{followUpText(lead, now)}</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="datetime-local"
                aria-label="Follow-up date and time (Dhaka)"
                value={fu}
                onChange={(e) => setFu(e.target.value)}
                className={`${inputCls} h-10 w-auto flex-1 py-0 [color-scheme:dark]`}
              />
              <button
                type="button"
                disabled={savingFu || !fu || fu === savedFu}
                onClick={() => {
                  const iso = fromDhakaInput(fu);
                  if (iso) saveFollowUp(iso);
                  else toast.error("Pick a date and time first");
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-40"
              >
                {savingFu ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />} Set
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {quick.map((q) => (
                <button key={q.label} type="button" title={q.title} disabled={savingFu} onClick={() => saveFollowUp(q.at())} className={ghostBtn}>
                  {q.label}
                </button>
              ))}
              <button type="button" disabled={savingFu || !lead.followUpAt} onClick={() => saveFollowUp(null)} className={ghostBtn}>
                Clear
              </button>
            </div>
            <p className="text-xs text-dim">You get one reminder email when it&apos;s due (while the lead is still open).</p>
          </section>

          {/* notes */}
          <section className="space-y-2">
            <label htmlFor="lead-notes" className={label}>
              Private notes
            </label>
            <textarea
              id="lead-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && notesDirty) saveNotes();
              }}
              rows={4}
              maxLength={10000}
              placeholder="Budget, next steps, call notes…"
              className={`${inputCls} resize-y leading-relaxed`}
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-dim">{notesDirty ? "Unsaved changes · Ctrl+Enter to save" : "Only you can see these."}</span>
              <button
                type="button"
                disabled={!notesDirty || savingNotes}
                onClick={saveNotes}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-40"
              >
                {savingNotes ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />} Save notes
              </button>
            </div>
          </section>

          {/* AI reply */}
          <section className="relative overflow-hidden rounded-xl border border-line bg-ink-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">
                  Reply with AI
                </p>
                <p className="mt-0.5 text-xs text-dim">Gemini writes a draft you can edit. Nothing is sent until you press Send reply.</p>
              </div>
              {!reply && (
                <button
                  type="button"
                  disabled={drafting || !aiReady}
                  onClick={draftReply}
                  title={aiReady ? undefined : "Add a Gemini API key in Settings > AI assistant"}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-paper px-4 text-sm font-medium text-ink disabled:opacity-50"
                >
                  {drafting ? <LoaderCircle className="size-4 animate-spin" /> : <PenLine className="size-4" />}
                  {drafting ? "Writing…" : "Draft reply with AI"}
                </button>
              )}
            </div>
            {!aiReady && <p className="mt-2 text-xs text-amber-300">Add a Gemini API key in Settings &gt; AI assistant to use this.</p>}

            {sentFrom && !reply && (
              <p role="status" className="mt-3 flex items-start gap-2 text-xs text-ok">
                <CircleCheck className="size-4 shrink-0" /> Sent from {sentFrom}. {unsaved ? "The copy couldn't be saved in Inbox." : "You can see it under this message in Inbox."}
              </p>
            )}

            {drafting && !reply && (
              <div aria-hidden className="mt-4 space-y-2">
                <div className="h-9 animate-pulse rounded-lg bg-ink-3" />
                <div className="h-36 animate-pulse rounded-lg bg-ink-3" />
              </div>
            )}

            {reply && (
              <div className={`mt-4 space-y-3 transition ${drafting || sending ? "pointer-events-none opacity-50" : ""}`} aria-busy={drafting || sending}>
                <label className="block space-y-1.5">
                  <span className={label}>Subject</span>
                  <input value={reply.subject} maxLength={200} disabled={sending} onChange={(e) => setReply({ ...reply, subject: e.target.value })} className={inputCls} />
                </label>
                <label className="block space-y-1.5">
                  <span className={label}>Reply</span>
                  <textarea
                    value={reply.body}
                    onChange={(e) => setReply({ ...reply, body: e.target.value })}
                    rows={10}
                    maxLength={10000}
                    disabled={sending}
                    className={`${inputCls} resize-y leading-relaxed`}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2 text-xs text-dim">
                  {sender ? (
                    <>
                      <span>From</span>
                      <SenderPicker compact senders={senders} value={sender} onChange={setVia} />
                      <span>Your signature is added automatically.</span>
                    </>
                  ) : (
                    <span className="text-amber-300">Email isn&apos;t set up. Add Gmail or your domain mailbox in Settings &gt; Email.</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!sender || sending || drafting || !reply.body.trim()}
                    onClick={sendDraft}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-50"
                  >
                    {sending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                    {sending ? "Sending…" : "Send reply"}
                  </button>
                  <a href={mailtoHref(lead.email, reply.subject, reply.body)} className={ghostBtn}>
                    <Mail className="size-3.5" /> Open in email app
                  </a>
                  <button type="button" onClick={() => copy(reply.body, "Reply")} className={ghostBtn}>
                    <Copy className="size-3.5" /> Copy
                  </button>
                  <button type="button" disabled={drafting || sending} onClick={draftReply} className={ghostBtn}>
                    {drafting ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Regenerate
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-line p-4">
          <button type="button" onClick={onDelete} className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-500/30 px-3.5 text-sm text-red-400 hover:bg-red-500/10">
            <Trash2 className="size-4" /> Delete
          </button>
          <button type="button" onClick={requestClose} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm text-dim hover:text-paper">
            Close
          </button>
        </footer>
      </motion.div>
    </motion.div>
  );
}
