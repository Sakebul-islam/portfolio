"use client";
import { useId, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { CircleAlert, Heart, LoaderCircle, Send, ShieldCheck, Star } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const MIN = 40;
const MAX = 800;
const field = "h-11 rounded-md bg-ink";
const RATING_TEXT = ["", "Poor", "Fair", "Good", "Great", "Excellent"];

/** Public testimonial form → POST /api/testimonials (saved as pending until approved in the admin). */
export default function TestimonialForm() {
  const id = useId();
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const [rating, setRating] = useState(5);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const len = text.trim().length;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    if (len < MIN) {
      setError(`Please write at least ${MIN} characters (${MIN - len} more).`);
      return;
    }
    setStatus("sending");
    setError("");
    const t = toast.loading("Sending your testimonial…");
    try {
      const res = await fetch("/api/testimonials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: d.get("name"),
          role: d.get("role"),
          company: d.get("company"),
          email: d.get("email"),
          text,
          rating,
          consent: d.get("consent") === "on",
          website: d.get("website"),
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success("Thank you — it means a lot!", { id: t });
        setStatus("sent");
        return;
      }
      const msg = out.error || "Something went wrong — please try again.";
      setError(msg);
      toast.error(msg, { id: t });
      setStatus("idle");
    } catch {
      setError("Network error — please check your connection and try again.");
      toast.error("Network error — please try again.", { id: t });
      setStatus("idle");
    }
  }

  if (status === "sent") {
    return (
      <div role="status" className="flex min-h-[28rem] flex-col items-start justify-center rounded-2xl border border-volt/30 bg-ink-2 p-6 sm:p-10">
        <span className="grid size-12 place-items-center rounded-lg bg-volt text-ink">
          <Heart aria-hidden className="size-6" />
        </span>
        <h2 className="mt-6 text-3xl font-medium tracking-tight">
          Thank you, <span className="serif text-volt">truly.</span>
        </h2>
        <p className="mt-3 max-w-md leading-relaxed text-dim">
          Your testimonial is in. I&apos;ll read it personally and add it to the site shortly. It was a pleasure working with you.
        </p>
        <Link href="/" className="btn btn-ghost mt-8 h-10 rounded-md px-4 text-sm">
          Back to the homepage
        </Link>
      </div>
    );
  }

  const shown = hover || rating;

  return (
    <form onSubmit={onSubmit} className="flex flex-col rounded-2xl border border-line bg-ink-2">
      <header className="border-b border-line px-6 py-4 sm:px-7">
        <h2 className="font-medium">Your testimonial</h2>
        <p className="text-sm text-dim">Fields marked * are required.</p>
      </header>

      <div className="space-y-5 p-6 sm:p-7">
        {/* Honeypot for bots — hidden from people and screen readers */}
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="text-paper/80">Your name *</span>
            <Input name="name" required minLength={2} maxLength={80} autoComplete="name" placeholder="Jane Doe" className={field} />
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="text-paper/80">Role</span>
            <Input name="role" maxLength={80} autoComplete="organization-title" placeholder="Product Manager" className={field} />
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="text-paper/80">Company</span>
            <Input name="company" maxLength={80} autoComplete="organization" placeholder="Acme Inc." className={field} />
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-paper/80">Email</span>
              <span className="text-xs text-dim">optional · never shown</span>
            </span>
            <Input name="email" type="email" maxLength={254} autoComplete="email" placeholder="jane@company.com" className={field} />
          </label>
        </div>

        <fieldset>
          <legend className="text-sm text-paper/80">Your rating *</legend>
          <div className="mt-1.5 flex flex-wrap items-center gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <label
                key={n}
                onMouseEnter={() => setHover(n)}
                className="cursor-pointer rounded-md p-1 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-volt/70"
              >
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
                <Star aria-hidden className={`size-7 transition ${n <= shown ? "scale-105 fill-volt text-volt" : "text-paper/25"}`} />
                <span className="sr-only">
                  {n} star{n > 1 ? "s" : ""} — {RATING_TEXT[n]}
                </span>
              </label>
            ))}
            <span aria-hidden className="ml-2 font-mono text-xs text-dim">
              {RATING_TEXT[shown]}
            </span>
          </div>
        </fieldset>

        <label className="block space-y-1.5 text-sm">
          <span className="flex items-baseline justify-between">
            <span className="text-paper/80">Your testimonial *</span>
            <span id={`${id}-count`} className={`font-mono text-xs ${len > MAX * 0.9 ? "text-amber-300" : len >= MIN ? "text-volt" : "text-dim"}`}>
              {len < MIN ? `${MIN - len} more to go · ` : ""}
              {len} / {MAX}
            </span>
          </span>
          <Textarea
            name="text"
            required
            minLength={MIN}
            maxLength={MAX}
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${id}-count`}
            placeholder="What did we work on, how was it, and what stood out?"
            className="field-sizing-content max-h-96 min-h-36 resize-none rounded-md bg-ink"
          />
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-ink/40 p-3.5 text-sm leading-relaxed">
          <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0 accent-[var(--volt)]" />
          <span className="text-dim">
            <span className="text-paper">You can show this on sakebul.com</span> with my name, role and company. *
          </span>
        </label>

        {error && (
          <p className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">
            <CircleAlert aria-hidden className="size-4 shrink-0" /> {error}
          </p>
        )}
      </div>

      <footer className="flex flex-col-reverse gap-3 border-t border-line px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <p className="flex items-center gap-1.5 text-xs text-dim">
          <ShieldCheck aria-hidden className="size-3.5 shrink-0" /> Reviewed by me before it appears.
        </p>
        <button type="submit" disabled={status === "sending"} className="btn btn-primary btn-magnetic h-11 rounded-md px-6">
          {status === "sending" ? (
            <>
              Sending <LoaderCircle aria-hidden className="size-4 animate-spin" />
            </>
          ) : (
            <>
              Send testimonial <Send aria-hidden className="size-4" />
            </>
          )}
        </button>
      </footer>
    </form>
  );
}
