"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CircleAlert, Clock, ExternalLink, FlaskConical, History, ListOrdered, LoaderCircle, MailCheck, Send, Square, X } from "lucide-react";
import { removeFromNewsletterQueue, sendNewsletterTest, sendPostNow, setNewsletterAuto, stopNewsletterSend } from "@/app/admin/newsletter-actions";
import { inputCls } from "../fields";

export type NlPost = { id: string; slug: string; title: string; publishedAt: string; sentAt: string | null };
type HistoryRow = { postId: string; slug: string; title: string; sent: number; failed: number; at: string; stopped?: boolean; error?: string };

type Props = {
  counts: { active: number; pending: number; unsubscribed: number };
  autoSend: boolean;
  enabledAt: string;
  mailReady: boolean;
  owner: string;
  sending: { post: NlPost; sent: number; failed: number; startedAt: string; manual: boolean } | null;
  queue: NlPost[];
  upcoming: NlPost[];
  history: HistoryRow[];
  posts: NlPost[];
};

const card = "rounded-2xl border border-line bg-ink-2 p-5 sm:p-6";
const h2 = "flex items-center gap-2 text-base font-medium";
const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" });

export default function NewsletterPanel({ counts, autoSend, enabledAt, mailReady, owner, sending, queue, upcoming, history, posts }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [auto, setAuto] = useState(autoSend);
  const [pick, setPick] = useState("");
  const picked = posts.find((p) => p.id === pick);

  const run = (fn: () => Promise<{ ok?: boolean; error?: string; message?: string }>, success?: string) =>
    start(async () => {
      const r = await fn();
      if (r.error) toast.error(r.error);
      else {
        toast.success(r.message || success || "Done");
        router.refresh();
      }
    });

  function toggle() {
    const on = !auto;
    setAuto(on);
    start(async () => {
      const r = await setNewsletterAuto(on);
      if (r.error) {
        setAuto(!on);
        toast.error(r.error);
      } else {
        toast.success(on ? "Auto-send is ON — new posts from now on are emailed" : "Auto-send is OFF");
        router.refresh();
      }
    });
  }

  async function sendPicked() {
    if (!picked) return;
    const ok = await confirmDialog({
      title: `Email this post to ${counts.active} subscriber${counts.active === 1 ? "" : "s"}?`,
      message: (
        <>
          <span className="text-paper">“{picked.title}”</span> goes out to every active subscriber now, in small batches.
          {picked.sentAt && <span className="mt-2 block text-amber-300">It was already emailed on {fmtDay(picked.sentAt)} — subscribers will get it again.</span>}
        </>
      ),
      confirmLabel: "Send now",
      tone: "primary",
      icon: "send",
    });
    if (!ok) return;
    run(() => sendPostNow(picked.id));
    setPick("");
  }

  const total = sending ? Math.max(counts.active, sending.sent + sending.failed) : 0;
  const pct = sending && total ? Math.min(100, Math.round(((sending.sent + sending.failed) / total) * 100)) : 0;

  return (
    <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-6">
        {/* ───────── Status ───────── */}
        <section className={`${card} relative overflow-hidden`}>
          <div aria-hidden className={`absolute -top-24 -right-24 size-64 rounded-full blur-3xl transition ${auto ? "bg-volt/15" : "bg-transparent"}`} />
          <div className="relative flex flex-wrap items-start justify-between gap-5">
            <div>
              <p className="label">Newsletter</p>
              <p className="mt-2 text-2xl font-medium tracking-tight">{auto ? "Emailing new posts" : "Auto-send is off"}</p>
              <p className="mt-2 max-w-lg text-sm text-dim">
                {auto ? (
                  <>
                    Posts published since <span className="text-paper">{fmt(enabledAt)}</span> go out automatically (fresh posts only — older ones you can
                    send by hand).
                  </>
                ) : (
                  "New posts aren't emailed. Turning it on only sends posts published from that moment on."
                )}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={auto}
              disabled={busy}
              onClick={toggle}
              className={`relative h-9 w-16 shrink-0 rounded-full border transition ${auto ? "border-volt bg-volt" : "border-line bg-ink-3"}`}
            >
              <span className={`absolute top-1 left-1 size-[26px] rounded-full transition-transform ${auto ? "translate-x-7 bg-ink" : "bg-paper"}`} />
              <span className="sr-only">Auto-send new posts</span>
            </button>
          </div>

          <dl className="relative mt-6 grid grid-cols-3 gap-3">
            {(
              [
                ["Active", counts.active, "text-volt"],
                ["Pending", counts.pending, "text-paper"],
                ["Unsubscribed", counts.unsubscribed, "text-dim"],
              ] as const
            ).map(([label, n, color]) => (
              <div key={label} className="rounded-xl border border-line bg-ink/50 p-3 sm:p-4">
                <dt className="text-xs text-dim">{label}</dt>
                <dd className={`mt-1 font-mono text-2xl ${color}`}>{n.toLocaleString()}</dd>
              </div>
            ))}
          </dl>

          {!mailReady && (
            <p className="relative mt-4 flex gap-2 rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs leading-relaxed text-amber-200">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Gmail isn&apos;t set up, so nobody can subscribe and nothing is sent. Add it in{" "}
                <Link href="/admin/settings" className="underline underline-offset-2">
                  Settings → Contact form email
                </Link>
                .
              </span>
            </p>
          )}

          <div className="relative mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy || !mailReady || !owner}
              onClick={() => run(sendNewsletterTest)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm text-dim transition hover:text-paper disabled:opacity-50"
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Send test of latest post to me
            </button>
            {owner && <span className="text-xs text-dim">→ {owner}</span>}
          </div>
        </section>

        {/* ───────── Queue & history ───────── */}
        <section className={card}>
          <h2 className={h2}>
            <ListOrdered className="size-4 text-volt" /> Queue
          </h2>

          {sending ? (
            <div className="mt-4 rounded-xl border border-volt/30 bg-volt/[0.05] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-volt">Sending now{sending.manual ? " · started by you" : ""}</p>
                  <p className="mt-1 truncate font-medium">{sending.post.title}</p>
                  <p className="mt-1 text-xs text-dim">
                    {sending.sent} sent{sending.failed ? ` · ${sending.failed} failed` : ""} · started {fmt(sending.startedAt)} · ~20 people per run (every
                    5 min)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: "Stop sending this post?",
                      message: "Whoever hasn't received it yet won't get it, and it won't restart.",
                      confirmLabel: "Stop sending",
                      tone: "danger",
                      icon: "warning",
                    });
                    if (ok) run(stopNewsletterSend, "Stopped");
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/30 px-3 text-sm text-red-300 transition hover:bg-red-500/10"
                >
                  <Square className="size-3.5" /> Stop
                </button>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Sending progress">
                <div className="h-full rounded-full bg-volt transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-dim">Nothing is being sent right now.</p>
          )}

          {queue.length > 0 && (
            <>
              <p className="label mt-6 mb-2">Sending next (by you)</p>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {queue.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <span className="font-mono text-xs text-dim">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{p.title}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: `Remove “${p.title}” from the queue?`,
                          message: "It won't be sent to subscribers unless you queue it again.",
                          confirmLabel: "Remove",
                          tone: "danger",
                        });
                        if (ok) run(() => removeFromNewsletterQueue(p.id), "Removed from the queue");
                      }}
                      aria-label={`Remove “${p.title}” from the queue`}
                      className="grid size-8 place-items-center rounded-lg text-dim transition hover:bg-ink-3 hover:text-paper"
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {upcoming.length > 0 && (
            <>
              <p className="label mt-6 mb-2">Up next (automatic)</p>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {upcoming.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <Clock className="size-3.5 shrink-0 text-dim" />
                    <span className="min-w-0 flex-1 truncate">{p.title}</span>
                    <span className="shrink-0 text-xs text-dim">{fmtDay(p.publishedAt)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mt-8 flex items-center gap-2 text-sm font-medium">
            <History className="size-4 text-dim" /> Sent
          </h3>
          {history.length === 0 ? (
            <p className="mt-2 text-sm text-dim">No newsletter has gone out yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {history.map((h) => (
                <li key={`${h.postId}-${h.at}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                  <MailCheck className="size-3.5 shrink-0 text-volt" />
                  <Link href={`/blog/${h.slug}`} target="_blank" className="min-w-0 flex-1 truncate hover:text-volt">
                    {h.title}
                  </Link>
                  <span className="shrink-0 font-mono text-xs text-dim">
                    {h.sent >= 0 ? `${h.sent} sent` : "sent"}
                    {h.failed ? ` · ${h.failed} failed` : ""}
                  </span>
                  {h.stopped && <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-dim">stopped</span>}
                  <span className="w-full text-xs text-dim sm:w-auto">{fmt(h.at)}</span>
                  {h.failed > 0 && h.error && (
                    <p className="w-full rounded-md border border-red-400/30 bg-red-400/5 px-2.5 py-1.5 font-mono text-[11px] text-red-300">Why it failed: {h.error}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ───────── Side ───────── */}
      <div className="min-w-0 space-y-6">
        <section className={card}>
          <h2 className={h2}>
            <Send className="size-4 text-volt" /> Send an older post
          </h2>
          <p className="mt-2 text-sm text-dim">Emails one post you pick to every active subscriber — nothing else older goes with it.</p>
          <label className="mt-4 block space-y-1.5">
            <span className="text-xs font-medium tracking-wide text-paper/80">Post</span>
            <select value={pick} onChange={(e) => setPick(e.target.value)} className={inputCls}>
              <option value="">Choose a published post…</option>
              {posts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title.length > 70 ? `${p.title.slice(0, 70)}…` : p.title} · {fmtDay(p.publishedAt)}
                  {p.sentAt ? " · sent" : ""}
                </option>
              ))}
            </select>
          </label>
          {picked?.sentAt && <p className="mt-2 text-xs text-amber-200">Already emailed on {fmtDay(picked.sentAt)} — it would go out again.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy || !picked || !mailReady}
              onClick={sendPicked}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink transition hover:brightness-95 disabled:opacity-50"
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />} Send this post now
            </button>
            {picked && (
              <Link href={`/blog/${picked.slug}`} target="_blank" className="inline-flex items-center gap-1 text-xs text-dim hover:text-paper">
                Preview <ExternalLink className="size-3" />
              </Link>
            )}
          </div>
        </section>

        <section className={`${card} text-sm leading-relaxed text-dim`}>
          <h2 className={`${h2} text-paper`}>How it works</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>Visitors subscribe on the blog and are added right away — no confirmation email.</li>
            <li>Each new post goes out in batches of up to 20 every 5 minutes, max 300 a day (Gmail&apos;s limit is ~500 for everything).</li>
            <li>Every email has a personal unsubscribe link and one-click unsubscribe for Gmail / Apple Mail.</li>
            <li>Turning auto-send on never emails posts from before — use “Send an older post” for that.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
