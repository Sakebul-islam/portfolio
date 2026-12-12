"use client";
import { useState } from "react";
import toast from "react-hot-toast";
import { Check, Copy, MessageSquareQuote } from "lucide-react";
import TestimonialCard, { type AdminTestimonial } from "./TestimonialCard";
import Pager, { usePaged } from "@/components/admin/Pager";
import { inputCls } from "../fields";

type Tab = "pending" | "approved" | "rejected";
const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: "pending", label: "Pending", empty: "Nothing waiting for review. Share the link below with a happy client." },
  { id: "approved", label: "Approved", empty: "None approved yet. The homepage section stays hidden until you approve one." },
  { id: "rejected", label: "Rejected", empty: "Nothing rejected." },
];

async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
    return true;
  } catch {
    toast.error("Couldn't copy. Please select the text instead.");
    return false;
  }
}

export default function TestimonialsPanel({ items, shareUrl, ownerName }: { items: AdminTestimonial[]; shareUrl: string; ownerName: string }) {
  const counts = { pending: 0, approved: 0, rejected: 0 } as Record<Tab, number>;
  for (const t of items) if (t.status in counts) counts[t.status as Tab]++;
  const [tab, setTab] = useState<Tab>(counts.pending || !counts.approved ? "pending" : "approved");
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState(
    `Hi [name], it was great working with you on [project]! If you have two minutes, I'd appreciate a short testimonial about the experience. It helps future clients a lot:\n\n${shareUrl}\n\nThank you!\n${ownerName}`,
  );

  const list = items.filter((t) => t.status === tab);
  const paged = usePaged(list, 10, tab);
  const featuredCount = items.filter((t) => t.status === "approved" && t.featured).length;

  return (
    <div className="grid gap-6 pb-24 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <div role="tablist" aria-label="Testimonials by status" className="mb-5 flex flex-wrap gap-2 text-sm">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`rounded-md border px-2.5 py-1.5 transition ${tab === t.id ? "border-transparent bg-ink-3 text-paper" : "border-transparent text-dim hover:text-paper"}`}
            >
              {t.label} <span className="text-xs tabular-nums opacity-70">{counts[t.id]}</span>
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "approved" && counts.approved > 9 && (
            <p className="mb-4 rounded-lg border border-line bg-ink-2 px-3 py-2.5 text-xs text-dim">
              The homepage shows 9: featured first ({featuredCount}), then the newest.
            </p>
          )}
          {list.length === 0 ? (
            <div className="grid place-items-center rounded-xl border border-dashed border-line p-14 text-center text-sm text-dim">
              <MessageSquareQuote className="mb-3 size-8" />
              {TABS.find((t) => t.id === tab)!.empty}
            </div>
          ) : (
            <>
            <ul className="space-y-4">
              {paged.rows.map((t) => (
                <TestimonialCard key={t.id} t={t} />
              ))}
            </ul>
            <Pager {...paged.pager} label="Testimonial pages" className="mt-5" />
            </>
          )}
        </div>
      </div>

      {/* ───────── Share ───────── */}
      <aside className="min-w-0">
        <section className="rounded-xl border border-line bg-ink-2 p-5 sm:p-6 xl:sticky xl:top-8">
          <h2 className="flex items-center gap-2 text-base font-medium">
            Ask a client
          </h2>
          <p className="mt-2 text-sm text-dim">Send this private link to someone you&apos;ve worked with. The page isn&apos;t indexed by search engines.</p>
          <div className="mt-4 flex gap-2">
            <input readOnly value={shareUrl} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} className={`${inputCls} font-mono text-xs`} />
            <button
              type="button"
              onClick={async () => {
                if (await copyText(shareUrl, "Link")) {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }
              }}
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium transition ${copied ? "bg-ink-3 text-ok" : "bg-volt text-ink hover:brightness-95"}`}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy share link"}
            </button>
          </div>

          <label className="mt-6 block space-y-1.5">
            <span className="text-xs text-dim">Message to send with it</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={9} className={`${inputCls} resize-y leading-relaxed`} />
            <span className="block text-xs text-dim">Replace [name] and [project] before sending.</span>
          </label>
          <button
            type="button"
            onClick={() => copyText(message, "Message")}
            className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm text-dim transition hover:text-paper"
          >
            <Copy className="size-4" /> Copy message
          </button>
        </section>
      </aside>
    </div>
  );
}
