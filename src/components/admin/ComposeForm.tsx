"use client";
import { useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import toast from "react-hot-toast";
import { History, LoaderCircle, Send } from "lucide-react";
import { sendEmail } from "@/app/admin/compose-actions";
import type { EmailSignature, MailSender } from "@/lib/mailer";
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

/** Your email signature, shown under the message exactly as it's sent (see signatureParts in lib/mailer). */
function EmailSignaturePreview({ sig }: { sig: EmailSignature }) {
  const phone = sig.phone?.replace(/[^\d+]/g, "");
  const links = (
    [
      ["My Resume", "Resume", sig.resume],
      ["My Portfolio", "Portfolio", sig.portfolio],
      ["LinkedIn Portfolio", "LinkedIn", sig.linkedin],
      ["Github Profile", "Github", sig.github],
    ] as const
  ).filter(([, , href]) => href && /^https?:\/\//.test(href));
  return (
    <div aria-label="Email signature" className="border-t border-dashed border-line px-3.5 py-3 text-sm leading-relaxed text-paper/85 select-text">
      <p>--</p>
      <p>Sincerely,</p>
      <p>{sig.name}</p>
      {phone && <p>Phone: {phone}</p>}
      {links.length > 0 && (
        <div className="mt-[1.6em]">
          {links.map(([label, text, href]) => (
            <p key={label}>
              {label}:{" "}
              <a href={href} target="_blank" rel="noopener noreferrer" className="text-sky-400 underline underline-offset-2 hover:text-sky-300">
                {text}
              </a>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Admin → Send email: To / Cc / Subject / message, sent from your own address. The draft is kept in this browser. */
export default function ComposeForm({ senders, initial, signature }: { senders: MailSender[]; initial: Partial<Draft>; signature: EmailSignature }) {
  const [sender, setVia] = useSenderChoice(senders);
  const [draft, setDraft] = useState<Draft>({ ...empty, ...initial });
  const [showCc, setShowCc] = useState(Boolean(initial.cc));
  const savedRaw = useSyncExternalStore(subscribe, readRaw, () => null);
  const saved = parse(savedRaw);
  const isEmpty = !draft.to && !draft.cc && !draft.subject && !draft.body;

  async function send(form: FormData) {
    let r;
    try {
      r = await sendEmail(undefined, form);
    } catch {
      return void toast.error("Couldn't confirm it was sent. Check your Sent mail before trying again.", { duration: 8000 });
    }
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
    ? "Email isn't set up. Add Gmail or your domain mailbox in Settings > Email."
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
          className="flex w-full items-center gap-2 rounded-lg border border-line bg-ink-3 px-3 py-2 text-left text-sm text-paper"
        >
          <History className="size-4 shrink-0" />
          <span className="truncate">Restore your unsent draft{saved.subject ? `: “${saved.subject}”` : ""}</span>
        </button>
      )}
      <label className="block">
        <span className="mb-1.5 flex items-center justify-between text-xs text-dim">
          To
          {!showCc && (
            <button type="button" onClick={() => setShowCc(true)} className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper">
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
      <div>
        <label htmlFor="compose-body" className="mb-1.5 block text-xs text-dim">
          Message
        </label>
        {/* One box like Gmail's: you type above, your email signature sits underneath and is added when it's sent. */}
        <div className="rounded-lg border border-line bg-ink transition focus-within:border-paper/40">
          <textarea
            id="compose-body"
            name="body"
            value={draft.body}
            onChange={set("body")}
            required
            rows={10}
            maxLength={20000}
            placeholder={"Hi …,\n\n"}
            className="block w-full resize-y bg-transparent px-3.5 py-2.5 text-sm leading-relaxed outline-none placeholder:text-dim/70"
          />
          <EmailSignaturePreview sig={signature} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-dim">{note} · Your email signature is added below the message. Up to 10 recipients.</p>
        <SendButton disabled={!sender} />
      </div>
    </form>
  );
}
