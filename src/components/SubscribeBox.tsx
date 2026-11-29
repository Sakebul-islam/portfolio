"use client";
import { useEffect, useId, useState } from "react";
import toast from "react-hot-toast";
import { Check, LoaderCircle, Mail, MailCheck, Send } from "lucide-react";

type Status = "idle" | "sending" | "subscribed" | "unsubscribed";

/**
 * "Get new articles by email" card — subscribes instantly via /api/subscribe (no confirmation email).
 * Also shows the result of the unsubscribe link (?unsubscribed=1) and of confirm links in older emails
 * (?subscribed=1|0), then tidies the URL.
 */
export default function SubscribeBox({ source = "blog", className = "" }: { source?: string; className?: string }) {
  const id = useId();
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const url = new URL(window.location.href);
    const subscribed = url.searchParams.get("subscribed");
    const unsubscribed = url.searchParams.get("unsubscribed");
    if (subscribed === null && unsubscribed === null) return;
    // Deferred (and only tidied up when it runs), so a Strict Mode effect re-run still sees the params.
    const t = setTimeout(() => {
      url.searchParams.delete("subscribed");
      url.searchParams.delete("unsubscribed");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      if (subscribed === "1") {
        setStatus("subscribed");
        toast.success("You're subscribed — new articles will land in your inbox.");
      } else if (subscribed === "0") {
        toast.error("That confirmation link isn't valid anymore — please subscribe again.");
      } else if (unsubscribed === "1") {
        setStatus("unsubscribed");
        toast.success("You've been unsubscribed. No more emails.");
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: d.get("email"), hp: d.get("website"), source }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatus("subscribed");
        form.reset();
        toast.success(out.message || "Almost done — check your inbox and confirm your subscription.");
        return;
      }
      const msg = out.error || "Something went wrong — please try again.";
      setError(msg);
      setStatus("idle");
      toast.error(msg);
    } catch {
      setError("Network error — please check your connection and try again.");
      setStatus("idle");
      toast.error("Network error — please try again.");
    }
  }

  const done = status === "subscribed";

  return (
    <section aria-labelledby={`${id}-title`} className={`@container ${className}`}>
      <div className="relative isolate overflow-hidden rounded-2xl border border-line bg-ink-2 p-6 sm:p-8">
        <div aria-hidden className="absolute -top-24 -right-16 -z-10 size-64 rounded-full bg-volt/10 blur-3xl" />
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-center @2xl:justify-between">
          <div className="max-w-md">
            <span className="grid size-10 place-items-center rounded-lg bg-volt/10 text-volt">
              {done ? <MailCheck aria-hidden className="size-5" /> : <Mail aria-hidden className="size-5" />}
            </span>
            <h2 id={`${id}-title`} className="mt-4 text-2xl font-medium tracking-tight text-balance sm:text-3xl">
              Get new articles <span className="serif text-volt">by email.</span>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-dim">One email per post, no spam — unsubscribe anytime.</p>
          </div>

          <div className="w-full @2xl:max-w-sm" aria-live="polite">
            {status === "subscribed" ? (
              <p role="status" className="flex items-start gap-3 rounded-xl border border-volt/30 bg-volt/[0.06] p-4 text-sm leading-relaxed">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-volt" />
                <span>
                  <span className="font-medium text-paper">You&apos;re subscribed.</span>{" "}
                  <span className="text-dim">The next article will land straight in your inbox.</span>
                </span>
              </p>
            ) : (
              <form onSubmit={onSubmit}>
                {status === "unsubscribed" && (
                  <p role="status" className="mb-3 text-sm text-dim">
                    You&apos;ve been unsubscribed. Changed your mind? Subscribe again below.
                  </p>
                )}
                {/* Honeypot for bots — hidden from people and screen readers */}
                <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
                <label htmlFor={`${id}-email`} className="sr-only">
                  Email address
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id={`${id}-email`}
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    inputMode="email"
                    placeholder="you@example.com"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                    className="h-11 w-full min-w-0 rounded-lg sm:flex-1 border border-line bg-ink px-3.5 text-sm outline-none transition placeholder:text-dim/70 focus:border-volt/60"
                  />
                  <button type="submit" disabled={status === "sending"} className="btn btn-primary h-11 shrink-0 rounded-lg px-5">
                    {status === "sending" ? (
                      <>
                        Subscribing <LoaderCircle aria-hidden className="size-4 animate-spin" />
                      </>
                    ) : (
                      <>
                        Subscribe <Send aria-hidden className="size-4" />
                      </>
                    )}
                  </button>
                </div>
                {error && (
                  <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-red-300">
                    {error}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
