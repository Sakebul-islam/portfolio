"use client";
import { confirmDialog } from "@/components/admin/confirm";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Ban, Check, LoaderCircle, Mail, Pencil, Save, Star, Trash2, X } from "lucide-react";
import { deleteTestimonial, setTestimonialFeatured, setTestimonialStatus, updateTestimonial } from "@/app/admin/testimonials-actions";
import { inputCls } from "../fields";

export type AdminTestimonial = {
  id: string;
  name: string;
  role: string;
  company: string;
  email: string;
  text: string;
  rating: number;
  status: string;
  featured: boolean;
  createdAt: string;
  approvedAt: string | null;
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" });
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm transition disabled:opacity-50";

function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  if (!onChange) {
    return (
      <span role="img" aria-label={`Rated ${value} out of 5`} className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} aria-hidden className={`size-4 ${n <= value ? "fill-amber-300 text-amber-300" : "text-paper/20"}`} />
        ))}
      </span>
    );
  }
  return (
    <fieldset className="flex items-center gap-0.5">
      <legend className="sr-only">Rating</legend>
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className="cursor-pointer rounded p-0.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-paper/50">
          <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
          <Star aria-hidden className={`size-5 ${n <= value ? "fill-amber-300 text-amber-300" : "text-paper/25"}`} />
          <span className="sr-only">
            {n} star{n > 1 ? "s" : ""}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export default function TestimonialCard({ t }: { t: AdminTestimonial }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: t.name, role: t.role, company: t.company, text: t.text, rating: t.rating });

  const run = (fn: () => Promise<{ ok?: boolean; error?: string }>, success: string, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.error) toast.error(r.error);
      else {
        toast.success(success);
        after?.();
        router.refresh();
      }
    });

  const who = [t.role, t.company].filter(Boolean).join(" · ");

  if (editing) {
    return (
      <li className="rounded-xl border border-line bg-ink-2 p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => updateTestimonial(t.id, draft), "Testimonial updated", () => setEditing(false));
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["name", "Name"],
                ["role", "Role"],
                ["company", "Company"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="block space-y-1.5">
                <span className="text-xs text-dim">{label}</span>
                <input value={draft[k]} maxLength={80} required={k === "name"} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className={inputCls} />
              </label>
            ))}
          </div>
          <Stars value={draft.rating} onChange={(rating) => setDraft({ ...draft, rating })} />
          <label className="block space-y-1.5">
            <span className="flex items-baseline justify-between text-xs text-dim">
              Text <span className="font-mono font-normal text-dim">{draft.text.trim().length} / 1000</span>
            </span>
            <textarea
              value={draft.text}
              maxLength={1000}
              required
              rows={5}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              className={`${inputCls} resize-y leading-relaxed`}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={`${btn} border-volt bg-volt font-medium text-ink`}>
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />} Save
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft({ name: t.name, role: t.role, company: t.company, text: t.text, rating: t.rating });
                setEditing(false);
              }}
              className={`${btn} border-line text-dim hover:text-paper`}
            >
              <X className="size-4" /> Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className={`rounded-xl border bg-ink-2 p-5 ${t.featured && t.status === "approved" ? "border-paper/20" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Stars value={t.rating} />
        <span className="flex items-center gap-2 text-xs text-dim">
          {t.featured && t.status === "approved" && <span className="rounded-md border border-line bg-ink-3 px-2 py-0.5 text-paper">Featured</span>}
          <span>Submitted {fmt(t.createdAt)}</span>
        </span>
      </div>
      <blockquote className="mt-3 leading-relaxed whitespace-pre-line text-paper/90">“{t.text}”</blockquote>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium">{t.name}</span>
        {who && <span className="text-dim">{who}</span>}
        {t.email && (
          <Link href={`/admin/compose?to=${encodeURIComponent(t.email)}`} className="inline-flex items-center gap-1 text-xs text-dim hover:text-paper" title="Write an email from the admin. The address is never shown on the site.">
            <Mail className="size-3.5" /> {t.email}
          </Link>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        {t.status !== "approved" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => setTestimonialStatus(t.id, "approved"), "Approved. It's on the homepage")}
            className={`${btn} border-volt bg-volt font-medium text-ink`}
          >
            <Check className="size-4" /> Approve
          </button>
        )}
        {t.status === "approved" && (
          <button
            type="button"
            disabled={busy}
            aria-pressed={t.featured}
            onClick={() => run(() => setTestimonialFeatured(t.id, !t.featured), t.featured ? "No longer featured" : "Featured. It's shown first")}
            className={`${btn} ${t.featured ? "border-line bg-ink-3 text-paper" : "border-line text-dim hover:text-paper"}`}
          >
            <Star className={`size-4 ${t.featured ? "fill-amber-300" : ""}`} /> {t.featured ? "Featured" : "Feature"}
          </button>
        )}
        {t.status !== "rejected" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => setTestimonialStatus(t.id, "rejected"), t.status === "approved" ? "Hidden from the site" : "Rejected")}
            className={`${btn} border-line text-dim hover:text-paper`}
          >
            <Ban className="size-4" /> {t.status === "approved" ? "Unpublish" : "Reject"}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => setEditing(true)} className={`${btn} border-line text-dim hover:text-paper`}>
          <Pencil className="size-4" /> Edit
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const ok = await confirmDialog({ title: `Delete the testimonial from ${t.name}?`, message: "This can't be undone.", tone: "danger" });
            if (ok) run(() => deleteTestimonial(t.id), "Testimonial deleted");
          }}
          className={`${btn} ml-auto border-red-500/30 text-red-300 hover:bg-red-500/10`}
        >
          <Trash2 className="size-4" /> Delete
        </button>
      </div>
    </li>
  );
}
