"use client";
import { useSyncExternalStore } from "react";
import type { MailSender, SenderVia } from "@/lib/mailer";

/* Which address you last sent from, remembered in this browser (shared by Send email and Inbox replies). */
const KEY = "admin.mail.via";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
function write(v: SenderVia) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* storage blocked — the choice just isn't remembered */
  }
  listeners.forEach((fn) => fn());
}

/** The sender to use: your last pick when it's still set up, otherwise the default (domain mailbox first). */
export function useSenderChoice(senders: MailSender[]): [MailSender | null, (v: SenderVia) => void] {
  const saved = useSyncExternalStore(subscribe, read, () => null);
  const current = senders.find((s) => s.via === saved) ?? senders[0] ?? null;
  return [current, write];
}

const label = (s: MailSender) => (s.via === "domain" ? "Domain mail" : "Gmail");

/** "From" choice: one button per address you can send as. With a single address it's just shown. */
export default function SenderPicker({
  senders,
  value,
  onChange,
  compact = false,
}: {
  senders: MailSender[];
  value: MailSender | null;
  onChange: (v: SenderVia) => void;
  compact?: boolean;
}) {
  if (senders.length <= 1)
    return <span className={`truncate font-medium ${compact ? "text-xs" : "text-sm"}`}>{value?.from ?? "Email isn't set up"}</span>;
  return (
    <div role="radiogroup" aria-label="Send from" className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-line bg-ink p-0.5">
      {senders.map((s) => {
        const on = value?.via === s.via;
        return (
          <button
            key={s.via}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(s.via)}
            title={`Send from ${s.from}`}
            className={`flex min-w-0 items-center gap-1.5 rounded-md px-2.5 transition ${compact ? "h-7 text-xs" : "h-8 text-sm"} ${
              on ? "bg-paper font-medium text-ink" : "text-dim hover:text-paper"
            }`}
          >
            <span className="truncate">{s.from}</span>
            <span className={`shrink-0 rounded px-1 text-[0.6rem] uppercase tracking-wide ${on ? "bg-ink/10" : "bg-ink-3"}`}>{label(s)}</span>
          </button>
        );
      })}
    </div>
  );
}
