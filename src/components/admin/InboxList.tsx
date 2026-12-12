"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import toast from "react-hot-toast";
import { ChevronLeft, ChevronRight, Copy, CornerDownRight, ExternalLink, LoaderCircle, MailOpen, MailWarning, Reply, Send, Trash2, X } from "lucide-react";
import { deleteMessage, replyToMessage, setMessageRead, type SentReply } from "@/app/admin/inbox-actions";
import type { MailSender, ReplySender } from "@/lib/mailer";
import SenderPicker, { useSenderChoice } from "./SenderPicker";
import Pager, { usePaged } from "@/components/admin/Pager";
import { queryLabel } from "@/lib/query-types";

export type InboxMessage = {
  id: string;
  name: string;
  email: string;
  type: string;
  message: string;
  ip: string;
  device: string;
  emailed: boolean;
  read: boolean;
  createdAt: string; // ISO
  /** Replies already sent from the admin, oldest first. */
  replies: SentReply[];
};

const ago = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Dhaka" });
};
const full = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "Asia/Dhaka", dateStyle: "full", timeStyle: "short" });

/** Who replies come from, in one line under the composer. */
function senderNote(sender: ReplySender) {
  if (!sender) return "Email isn't set up. Add Gmail or your domain mailbox in Settings > Email.";
  if (sender.via === "domain") return `Sends from ${sender.from}`;
  return sender.replyTo ? `Sends via Gmail (${sender.from}); their answer goes to ${sender.replyTo}` : `Sends from ${sender.from} (Gmail)`;
}

/** Reply box for the open message: writes an email, sends it, and adds it to the thread. Ctrl/⌘ + Enter sends. */
function ReplyBox({ message, senders, onSent }: { message: InboxMessage; senders: MailSender[]; onSent: (r: SentReply) => void }) {
  const [sender, setVia] = useSenderChoice(senders);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const firstName = message.name.split(" ")[0];

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const r = await replyToMessage(message.id, body, sender?.via);
      if ("error" in r) return void toast.error(r.error, { duration: 8000 });
      setDraft("");
      onSent(r.reply);
      toast.success(r.unsaved ? `Sent to ${message.email}, but the copy couldn't be saved here` : `Reply sent to ${message.email}`);
    } catch {
      toast.error("Couldn't confirm it was sent. Check your Sent mail before trying again.", { duration: 8000 });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="border-t border-line p-4">
      <label htmlFor={`reply-${message.id}`} className="sr-only">
        Reply to {message.name}
      </label>
      <textarea
        id={`reply-${message.id}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void send();
          }
        }}
        rows={4}
        maxLength={10000}
        disabled={!sender || sending}
        placeholder={`Hi ${firstName},\n\nThanks for reaching out…`}
        className="w-full resize-y rounded-lg border border-line bg-ink px-3 py-2.5 text-sm leading-relaxed outline-none transition focus:border-paper/40 disabled:opacity-60"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-dim">
          {senders.length > 1 && <SenderPicker compact senders={senders} value={sender} onChange={setVia} />}
          <span>{senderNote(sender)} · Ctrl/⌘ + Enter to send</span>
        </div>
        <button
          type="button"
          onClick={send}
          disabled={!sender || sending || !draft.trim()}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-5 text-sm font-medium text-ink transition disabled:opacity-50"
        >
          {sending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
          {sending ? "Sending…" : "Send reply"}
        </button>
      </div>
    </div>
  );
}

export default function InboxList({ messages, senders }: { messages: InboxMessage[]; senders: MailSender[] }) {
  const router = useRouter();
  const [items, setItems] = useState(messages);
  const paged = usePaged(items, 20);
  const [openId, setOpenId] = useState<string | null>(null);
  const [, start] = useTransition();
  // When the server sends a fresh list (after router.refresh), adopt it.
  const [prev, setPrev] = useState(messages);
  if (prev !== messages) {
    setPrev(messages);
    setItems(messages);
  }

  const index = items.findIndex((m) => m.id === openId);
  const current = index >= 0 ? items[index] : null;

  const open = useCallback(
    (id: string) => {
      setOpenId(id);
      const m = items.find((x) => x.id === id);
      if (m && !m.read) {
        setItems((all) => all.map((x) => (x.id === id ? { ...x, read: true } : x)));
        start(async () => {
          await setMessageRead(id, true);
          router.refresh(); // update the sidebar badge
        });
      }
    },
    [items, router],
  );
  const close = () => setOpenId(null);
  const step = (dir: 1 | -1) => {
    const next = items[index + dir];
    if (next) open(next.id);
  };

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      // While typing a reply, arrows and j / k belong to the text box, not message navigation.
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable)) return;
      if (e.key === "ArrowDown" || e.key === "j") step(1);
      if (e.key === "ArrowUp" || e.key === "k") step(-1);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  });

  const markUnread = (m: InboxMessage) =>
    start(async () => {
      setItems((all) => all.map((x) => (x.id === m.id ? { ...x, read: false } : x)));
      close();
      await setMessageRead(m.id, false);
      router.refresh();
      toast.success("Marked as unread");
    });

  const remove = async (m: InboxMessage) => {
    const ok = await confirmDialog({ title: `Delete the message from ${m.name}?`, message: "This can't be undone.", tone: "danger" });
    if (!ok) return;
    start(async () => {
      setItems((all) => all.filter((x) => x.id !== m.id));
      close();
      const r = await deleteMessage(m.id);
      if (r?.ok) toast.success("Message deleted");
      else toast.error(r?.error ?? "Couldn't delete");
      router.refresh();
    });
  };

  const replyHref = (m: InboxMessage) =>
    `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Re: your message on sakebul.com")}&body=${encodeURIComponent(
      `\n\n\nOn ${full(m.createdAt)}, ${m.name} wrote:\n> ${m.message.split("\n").join("\n> ")}`,
    )}`;

  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {paged.rows.map((m) => (
          <li key={m.id}>
            <button
              onClick={() => open(m.id)}
              className={`flex w-full items-start gap-4 p-4 text-left transition hover:bg-ink-2 ${m.read ? "" : "bg-paper/[0.025]"}`}
            >
              <span className={`mt-1 grid size-9 shrink-0 place-items-center rounded-full font-medium ${m.read ? "bg-ink-3 text-dim" : "bg-ink-3 text-paper"}`}>
                {m.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className={`truncate ${m.read ? "" : "font-semibold"}`}>
                    {m.name} <span className="font-normal text-dim">· {m.email}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-dim">
                    {!m.read && <span className="size-2 rounded-full bg-volt" aria-label="Unread" />}
                    {ago(m.createdAt)}
                  </span>
                </span>
                <span className="mt-1 flex items-start gap-2 text-sm text-dim">
                  <span className="mt-0.5 shrink-0 rounded border border-line bg-ink-3 px-1.5 py-px text-xs font-normal text-dim">{queryLabel(m.type)}</span>
                  <span className="line-clamp-2">{m.message}</span>
                </span>
                {!m.emailed && (
                  <span className="mt-2 inline-flex items-center gap-1 text-xs text-amber-300">
                    <MailWarning className="size-3.5" /> Email notification wasn&apos;t sent. Saved here only
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Pager {...paged.pager} label="Inbox pages" className="mt-4" />

      <AnimatePresence>
        {current && (
          <motion.div
            className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="msg-title"
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
              className="flex max-h-[88svh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-ink-2 shadow-2xl"
            >
              <header className="flex items-center gap-4 border-b border-line p-5">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-ink-3 text-base font-medium text-paper">
                  {current.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p id="msg-title" className="flex items-center gap-2 truncate font-medium">
                    {current.name}
                    <span className="rounded border border-line bg-ink-3 px-1.5 py-px text-xs font-normal text-dim">{queryLabel(current.type)}</span>
                  </p>
                  <button
                    onClick={() => navigator.clipboard.writeText(current.email).then(() => toast.success("Email copied"))}
                    className="inline-flex items-center gap-1.5 text-sm text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper"
                    title="Copy email"
                  >
                    {current.email} <Copy className="size-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => step(-1)} disabled={index <= 0} aria-label="Newer message" className="grid size-9 place-items-center rounded-lg text-dim hover:bg-ink-3 hover:text-paper disabled:opacity-30">
                    <ChevronLeft className="size-4" />
                  </button>
                  <span className="text-xs text-dim tabular-nums">
                    {index + 1}/{items.length}
                  </span>
                  <button onClick={() => step(1)} disabled={index >= items.length - 1} aria-label="Older message" className="grid size-9 place-items-center rounded-lg text-dim hover:bg-ink-3 hover:text-paper disabled:opacity-30">
                    <ChevronRight className="size-4" />
                  </button>
                  <button onClick={close} aria-label="Close" className="ml-1 grid size-9 place-items-center rounded-lg text-dim hover:bg-ink-3 hover:text-paper">
                    <X className="size-4" />
                  </button>
                </div>
              </header>

              <div data-lenis-prevent className="flex-1 overflow-y-auto">
                <p className="p-6 pb-3 leading-relaxed whitespace-pre-wrap break-words">{current.message}</p>
                <p className="px-6 pb-4 text-xs text-dim tabular-nums">
                  {full(current.createdAt)} (Dhaka) · IP {current.ip || "–"} · {current.device && `${current.device} · `} {current.emailed ? "email notification sent" : "not emailed"}
                </p>
                {current.replies.length > 0 && (
                  <ol className="space-y-3 border-t border-line p-6" aria-label="Your replies">
                    {current.replies.map((r) => (
                      <li key={r.id} className="rounded-xl border border-paper/25 bg-ink-3 p-4">
                        <p className="mb-2 flex flex-wrap items-center gap-x-2 text-xs text-dim">
                          <CornerDownRight className="size-3.5 text-dim" /> You replied · {ago(r.sentAt)} · from {r.fromAddress}
                        </p>
                        <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{r.body}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <ReplyBox
                key={current.id}
                message={current}
                senders={senders}
                onSent={(r) => {
                  setItems((all) => all.map((x) => (x.id === current.id ? { ...x, read: true, replies: [...x.replies, r] } : x)));
                  router.refresh();
                }}
              />

              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
                <div className="flex gap-2">
                  <button onClick={() => markUnread(current)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-dim hover:text-paper">
                    <MailOpen className="size-4" /> Mark unread
                  </button>
                  <button onClick={() => remove(current)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-red-500/30 px-3 text-sm text-red-400 hover:bg-red-500/10">
                    <Trash2 className="size-4" /> Delete
                  </button>
                </div>
                <a href={replyHref(current)} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-dim hover:bg-ink-3 hover:text-paper">
                  <Reply className="size-4" /> Open in email app <ExternalLink className="size-3.5" />
                </a>
              </footer>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
