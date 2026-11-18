"use client";
import { useState } from "react";
import { ArrowUpRight, Check, CircleAlert, Copy, LoaderCircle, Send } from "lucide-react";
import toast from "react-hot-toast";
import { useProfile } from "./SiteProvider";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LineReveal, Reveal } from "./Reveal";

export default function Contact() {
  const profile = useProfile();
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(profile.email);
      toast.success("Email copied to clipboard");
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy — please select the email instead");
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setStatus("sending");
    setError("");
    const t = toast.loading("Sending your message…");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success("Message sent — I'll get back to you soon!", { id: t });
        setStatus("sent");
        form.reset();
        return;
      }
      if (out.fallback) {
        toast("Opening your email app instead…", { id: t, icon: "✉️" });
        // Email isn't configured / Gmail is down: hand off to the visitor's mail app instead.
        const body = `${d.message}

— ${d.name} (${d.email})`;
        window.location.href = `mailto:${profile.email}?subject=${encodeURIComponent(
          `Project enquiry from ${d.name}`,
        )}&body=${encodeURIComponent(body)}`;
        setStatus("idle");
        return;
      }
      setError(out.error || "Something went wrong. Please try again.");
      toast.error(out.error || "Something went wrong. Please try again.", { id: t });
      setStatus("error");
    } catch {
      setError("Network error — please check your connection and try again.");
      toast.error("Network error — please try again.", { id: t });
      setStatus("error");
    }
  }

  return (
    <section id="contact" className="mx-auto max-w-[1400px] px-5 py-28 sm:px-8">
      <div className="border-t border-line pt-6">
        <p className="label">(06) Contact</p>
        <h2 className="mt-10 text-[clamp(3rem,9vw,9rem)] leading-[0.9] font-medium tracking-[-0.045em]">
          <LineReveal
            lines={[
              <span key="1">Have an idea?</span>,
              <span key="2">
                Let&apos;s <span className="serif text-volt">build it.</span>
              </span>,
            ]}
          />
        </h2>
      </div>

      <div className="mt-16 grid gap-10 lg:grid-cols-12">
        <Reveal className="lg:col-span-5">
          <p className="max-w-sm leading-relaxed text-dim">
            Open to full-time roles, freelance projects and collaborations. I usually reply within a day.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href={`mailto:${profile.email}`}
              className="group inline-flex items-center gap-2 border-b border-paper/30 pb-1 text-xl transition hover:border-volt hover:text-volt sm:text-2xl"
            >
              {profile.email}
              <ArrowUpRight className="size-5 transition-transform group-hover:rotate-45" />
            </a>
            <button
              onClick={copy}
              aria-label="Copy email address"
              className="grid size-10 place-items-center rounded-full border border-line text-dim transition hover:text-paper"
            >
              {copied ? <Check className="size-4 text-volt" /> : <Copy className="size-4" />}
            </button>
          </div>
          <a href={profile.phoneHref} className="mt-4 block text-dim transition hover:text-paper">
            {profile.phone}
          </a>

          <ul className="mt-10 border-t border-line">
            {profile.socials.map((s) => (
              <li key={s.label}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between border-b border-line py-4 text-lg transition hover:pl-2 hover:text-volt"
                >
                  {s.label}
                  <ArrowUpRight className="size-5 text-dim transition group-hover:rotate-45 group-hover:text-volt" />
                </a>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={0.1} className="lg:col-span-6 lg:col-start-7">
          {!profile.features.contactForm ? (
            <div className="tile flex min-h-[20rem] flex-col items-start justify-center p-6 sm:p-10">
              <p className="label">Get in touch</p>
              <h3 className="mt-4 text-3xl font-medium tracking-tight">
                The quickest way is <span className="serif text-volt">email.</span>
              </h3>
              <a
                href={`mailto:${profile.email}`}
                className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-volt px-6 font-medium text-ink"
              >
                Email {profile.email} <ArrowUpRight className="size-4" />
              </a>
            </div>
          ) : status === "sent" ? (
            <div className="tile flex min-h-[26rem] flex-col items-start justify-center p-6 sm:p-10" role="status">
              <span className="grid size-14 place-items-center rounded-2xl bg-volt text-ink">
                <Check className="size-7" />
              </span>
              <h3 className="mt-6 text-3xl font-medium tracking-tight">
                Message <span className="serif text-volt">sent.</span>
              </h3>
              <p className="mt-3 max-w-sm leading-relaxed text-dim">
                Thanks for reaching out — it&apos;s in my inbox now. I usually reply within a day.
              </p>
              <button
                onClick={() => setStatus("idle")}
                className="mt-8 rounded-full border border-line px-5 py-2.5 text-sm transition hover:border-paper/40"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="tile space-y-5 p-6 sm:p-8">
              <p className="label">Send a message</p>
              {/* Honeypot for bots — hidden from people and screen readers */}
              <input name="company" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
              <div className="grid gap-5 sm:grid-cols-2">
                <label className="space-y-2 text-sm">
                  <span className="text-dim">Your name</span>
                  <Input name="name" required maxLength={80} placeholder="Jane Doe" className="h-12 rounded-xl" />
                </label>
                <label className="space-y-2 text-sm">
                  <span className="text-dim">Email</span>
                  <Input name="email" type="email" required maxLength={120} placeholder="jane@company.com" className="h-12 rounded-xl" />
                </label>
              </div>
              <label className="block space-y-2 text-sm">
                <span className="text-dim">Tell me about your project</span>
                <Textarea name="message" required maxLength={4000} rows={6} placeholder="I'm looking for help with…" className="rounded-xl" />
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="group inline-flex h-12 items-center gap-2 rounded-full bg-volt px-7 font-medium text-ink transition hover:gap-3 disabled:opacity-70"
                >
                  {status === "sending" ? (
                    <>
                      Sending <LoaderCircle className="size-4 animate-spin" />
                    </>
                  ) : (
                    <>
                      Send message <Send className="size-4" />
                    </>
                  )}
                </button>
                {status === "error" && (
                  <p className="flex items-center gap-2 text-sm text-red-400" role="alert">
                    <CircleAlert className="size-4 shrink-0" /> {error}
                  </p>
                )}
              </div>
            </form>
          )}
        </Reveal>
      </div>
    </section>
  );
}
