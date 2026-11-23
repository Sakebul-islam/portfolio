"use client";
import { useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import toast from "react-hot-toast";
import { History, LoaderCircle, Send } from "lucide-react";
import { sendEmail } from "@/app/admin/compose-actions";
import type { MailSender } from "@/lib/mailer";
import { inputCls } from "./fields";
import SenderPicker, { useSenderChoice } from "./SenderPicker";

const DRAFT_KEY = "admin.compose.draft";
type Draft = { to: string; cc: string; subject: string; body: string };
const empty: Draft = { to: "", cc: "", subject: "", body: "" };

/* The unsent draft lives in this browser's storage (a per-viewer convenience; nothing breaks without it). */
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const readRaw = () => {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
};
function writeDraft(d: Draft | null) {
  try {
    if (d && (d.to || d.cc || d.subject || d.body)) localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage blocked — drafts just aren't kept */
  }
  listeners.forEach((fn) => fn());
}
const parse = (raw: string | null): Draft | null => {
  try {
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<Draft>) } : null;
  } catch {
    return null;
  }
};

function SendButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="inline-flex h-11 items-center gap-2 rounded-lg bg-volt px-6 text-sm font-medium text-ink transition disabled:opacity-50"
    >
      {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
      {pending ? "Sending…" : "Send email"}
    </button>
  );
}

/** Admin → Send email: To / Cc / Subject / message, sent from your own address. The draft is kept in this browser. */
export default function ComposeForm({ senders, initial }: { senders: MailSender[]; initial: Partial<Draft> }) {
  const [sender, setVia] = useSenderChoice(senders);
  const [draft, setDraft] = useState<Draft>({ ...empty, ...initial });
  const [showCc, setShowCc] = useState(Boolean(initial.cc));
  const savedRaw = useSyncExternalStore(subscribe, readRaw, () => null);
  const saved = parse(savedRaw);
  const isEmpty = !draft.to && !draft.cc && !draft.subject && !draft.body;

  async function send(form: FormData) {
    const r = await sendEmail(undefined, form);
    if (r?.error) return void toast.error(r.error, { duration: 8000 });
    if (r?.ok) {
      toast.success(`Sent to ${r.sentTo}`);
      setDraft(empty);
      setShowCc(false);
      writeDraft(null);
    }
  }

  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const next = { ...draft, [k]: e.target.value };
    setDraft(next);
    writeDraft(next);
  };

  const note = !sender
    ? "Email isn't set up — add Gmail or your domain mailbox in Settings → Email."
    : sender.via === "domain"
      ? `Sends from ${sender.from}`
      : sender.replyTo
        ? `Sends via Gmail (${sender.from}); replies go to ${sender.replyTo}`
        : `Sends from ${sender.from} (Gmail)`;


  return (
    <form action={send} className="space-y-4 rounded-xl border border-line bg-ink-2 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-ink px-3 py-2 text-sm">
        <span className="text-dim">From</span>
        <SenderPicker senders={senders} value={sender} onChange={setVia} />
        {sender && <input type="hidden" name="via" value={sender.via} />}
      </div>
      {saved && isEmpty && (
        <button
          type="button"
          onClick={() => {
            setDraft(saved);
            setShowCc(Boolean(saved.cc));
          }}
          className="flex w-full items-center gap-2 rounded-lg border border-volt/30 bg-volt/[0.06] px-3 py-2 text-left text-sm text-volt"
        >
          <History className="size-4 shrink-0" />
          <span className="truncate">Restore your unsent draft{saved.subject ? `: “${saved.subject}”` : ""}</span>
        </button>
      )}
      <label className="block">
        <span className="mb-1.5 flex items-center justify-between text-xs text-dim">
          To
          {!showCc && (
            <button type="button" onClick={() => setShowCc(true)} className="text-volt hover:underline">
              Add Cc
            </button>
          )}
        </span>
        <input name="to" value={draft.to} onChange={set("to")} required placeholder="client@company.com, another@company.com" autoComplete="off" className={inputCls} />
      </label>
      {showCc && (
        <label className="block">
          <span className="mb-1.5 block text-xs text-dim">Cc</span>
          <input name="cc" value={draft.cc} onChange={set("cc")} placeholder="Optional" autoComplete="off" className={inputCls} />
        </label>
      )}
      <label className="block">
        <span className="mb-1.5 block text-xs text-dim">Subject</span>
        <input name="subject" value={draft.subject} onChange={set("subject")} required maxLength={200} className={inputCls} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs text-dim">Message</span>
        <textarea
          name="body"
          value={draft.body}
          onChange={set("body")}
          required
          rows={12}
          maxLength={20000}
          placeholder={"Hi …,\n\n"}
          className={`${inputCls} h-auto resize-y py-2.5 leading-relaxed`}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-dim">{note} · Your signature (name, phone, and resume, portfolio, LinkedIn and GitHub links) is added at the end. Up to 10 recipients.</p>
        <SendButton disabled={!sender} />
      </div>
    </form>
  );
}
