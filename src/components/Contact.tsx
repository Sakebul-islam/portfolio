"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, CircleAlert, Clock, Copy, LoaderCircle, Mail, MapPin, Phone, Send, ShieldCheck } from "lucide-react";
import { SiFacebook, SiGithub, SiInstagram, SiX, SiYoutube } from "react-icons/si";
import { FaLinkedinIn } from "react-icons/fa";
import Tooltip from "./Tooltip";
import toast from "react-hot-toast";
import { useProfile } from "./SiteProvider";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LineReveal, Reveal } from "./Reveal";
import QuerySelect from "./QuerySelect";
import LocalTime from "./LocalTime";
import { LogoMark } from "./Logo";
import { queryLabel, type QueryType } from "@/lib/query-types";

const MAX = 4000;

/** Brand icon + hover fill colour for each network. */
const SOCIAL: Record<string, { Icon: React.ComponentType<{ className?: string }>; bg: string; fg: string }> = {
  GitHub: { Icon: SiGithub, bg: "#f4f3ee", fg: "#0a0a0b" },
  LinkedIn: { Icon: FaLinkedinIn, bg: "#0A66C2", fg: "#ffffff" },
  Facebook: { Icon: SiFacebook, bg: "#1877F2", fg: "#ffffff" },
  X: { Icon: SiX, bg: "#f4f3ee", fg: "#0a0a0b" },
  Instagram: { Icon: SiInstagram, bg: "linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)", fg: "#ffffff" },
  YouTube: { Icon: SiYoutube, bg: "#FF0000", fg: "#ffffff" },
};

/** "github.com/Sakebul-islam" style handle for the tooltip. */
const handle = (href: string) => href.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

const PLACEHOLDER: Record<QueryType, string> = {
  job: "Tell me about the role, team and stack…",
  freelance: "What are you building? Timeline and budget help a lot…",
  collab: "What's the idea and how would we work together?",
  question: "Ask me anything about my work, stack or a blog post…",
  general: "Hi Sakebul, …",
};

const field = "h-11 rounded-md bg-ink";

export default function Contact({ variant = "section" }: { variant?: "section" | "page" }) {
  const profile = useProfile();
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  const [type, setType] = useState<QueryType>("freelance");
  const [message, setMessage] = useState("");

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
        setMessage("");
        form.reset();
        return;
      }
      if (out.fallback) {
        toast("Opening your email app instead…", { id: t, icon: "✉️" });
        // Email isn't configured / Gmail is down: hand off to the visitor's mail app instead.
        const body = `${d.message}\n\n— ${d.name} (${d.email})`;
        window.location.href = `mailto:${profile.email}?subject=${encodeURIComponent(`${queryLabel(d.type)} — ${d.name}`)}&body=${encodeURIComponent(body)}`;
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
    <section id="contact" className={`mx-auto max-w-[1400px] px-5 sm:px-8 ${variant === "page" ? "py-16" : "py-8 md:py-10"}`}>
      {variant === "section" && (
        <div className="mb-16 border-t border-line pt-6">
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
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* ───────── Details ───────── */}
        <Reveal className="lg:col-span-5">
          <aside className="flex h-full flex-col rounded-xl border border-line bg-ink-2 p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <LogoMark className="size-11" />
              <div className="min-w-0">
                <p className="font-medium">{profile.name}</p>
                <p className="truncate text-sm text-dim">{profile.role}</p>
              </div>
            </div>
            {profile.available && (
              <p className="mt-5 inline-flex w-fit items-center gap-2 rounded-md border border-volt/25 bg-volt/[0.07] px-2.5 py-1 text-xs text-volt">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-volt opacity-70" />
                  <span className="relative inline-flex size-2 rounded-full bg-volt" />
                </span>
                {profile.availableText}
              </p>
            )}

            <ul className="mt-6 space-y-2">
              <li className="group flex items-center gap-3 rounded-lg border border-line bg-ink/40 p-3 transition duration-300 hover:-translate-y-0.5 hover:border-volt/30 hover:bg-ink/70">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-ink-3 text-dim transition duration-300 group-hover:scale-110 group-hover:bg-volt/10 group-hover:text-volt">
                  <Mail className="size-4" />
                </span>
                <a href={`mailto:${profile.email}`} className="min-w-0 flex-1">
                  <span className="block text-xs text-dim">Email</span>
                  <span className="block truncate text-sm">{profile.email}</span>
                </a>
                <Tooltip label={copied ? "Copied!" : "Copy email"}>
                  <button
                    type="button"
                    onClick={copy}
                    aria-label="Copy email address"
                    className={`grid size-9 shrink-0 place-items-center rounded-md border transition duration-300 active:scale-90 ${
                      copied ? "border-volt bg-volt text-ink" : "border-line text-dim hover:-translate-y-0.5 hover:border-volt/50 hover:text-volt"
                    }`}
                  >
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  </button>
                </Tooltip>
              </li>
              <li>
                <a href={profile.phoneHref} className="group flex items-center gap-3 rounded-lg border border-line bg-ink/40 p-3 transition duration-300 hover:-translate-y-0.5 hover:border-volt/30 hover:bg-ink/70">
                  <span className="grid size-9 shrink-0 place-items-center rounded-md bg-ink-3 text-dim transition duration-300 group-hover:scale-110 group-hover:bg-volt/10 group-hover:text-volt">
                    <Phone className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-dim">Phone / WhatsApp</span>
                    <span className="block text-sm">{profile.phone}</span>
                  </span>
                  <ArrowUpRight className="size-4 text-dim transition group-hover:rotate-45 group-hover:text-volt" />
                </a>
              </li>
              <li className="flex items-center gap-3 rounded-lg border border-line bg-ink/40 p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-ink-3 text-dim">
                  <MapPin className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-dim">Based in</span>
                  <span className="block text-sm">{profile.location}</span>
                </span>
                <span className="font-mono text-xs text-dim">
                  <LocalTime />
                </span>
              </li>
              <li className="flex items-center gap-3 rounded-lg border border-line bg-ink/40 p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-ink-3 text-dim">
                  <Clock className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-dim">Response time</span>
                  <span className="block text-sm">Usually within 24 hours</span>
                </span>
              </li>
            </ul>

            <div className="mt-auto pt-6">
              <p className="label mb-3">Elsewhere</p>
              <div className="flex flex-wrap gap-2.5">
                {profile.socials.map((s) => {
                  const brand = SOCIAL[s.label];
                  const Icon = brand?.Icon;
                  return (
                    <Tooltip key={s.label} label={s.label} hint={handle(s.href)}>
                      <a
                        href={s.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${s.label} — ${handle(s.href)}`}
                        style={{ ["--fill" as string]: brand?.bg ?? "var(--volt)", ["--on" as string]: brand?.fg ?? "var(--ink)" }}
                        className="group/s relative grid size-12 place-items-center overflow-hidden rounded-lg border border-line bg-ink/40 text-dim transition duration-300 hover:-translate-y-1 hover:border-transparent hover:text-[var(--on)] hover:shadow-[0_12px_30px_-10px_rgba(0,0,0,.9)] focus-visible:-translate-y-1 active:scale-95"
                      >
                        {/* brand colour sweeps up from the bottom on hover */}
                        <span
                          aria-hidden
                          className="absolute inset-0 translate-y-full transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] group-hover/s:translate-y-0 group-focus-visible/s:translate-y-0"
                          style={{ background: "var(--fill)" }}
                        />
                        <span className="relative transition-transform duration-300 group-hover/s:scale-110">
                          {Icon ? <Icon aria-hidden className="size-[1.15rem]" /> : <ArrowUpRight aria-hidden className="size-4" />}
                        </span>
                      </a>
                    </Tooltip>
                  );
                })}
              </div>
            </div>
          </aside>
        </Reveal>

        {/* ───────── Form ───────── */}
        <Reveal delay={0.1} className="lg:col-span-7">
          {!profile.features.contactForm ? (
            <div className="flex h-full min-h-[20rem] flex-col items-start justify-center rounded-xl border border-line bg-ink-2 p-6 sm:p-10">
              <p className="label">Get in touch</p>
              <h3 className="mt-4 text-3xl font-medium tracking-tight">
                The quickest way is <span className="serif text-volt">email.</span>
              </h3>
              <a href={`mailto:${profile.email}`} className="btn btn-primary mt-6 h-11 rounded-md px-5">
                Email {profile.email} <ArrowUpRight className="size-4" />
              </a>
            </div>
          ) : status === "sent" ? (
            <div className="flex h-full min-h-[28rem] flex-col items-start justify-center rounded-xl border border-volt/30 bg-ink-2 p-6 sm:p-10" role="status">
              <span className="grid size-12 place-items-center rounded-lg bg-volt text-ink">
                <Check className="size-6" />
              </span>
              <h3 className="mt-6 text-3xl font-medium tracking-tight">
                Message <span className="serif text-volt">sent.</span>
              </h3>
              <p className="mt-3 max-w-sm leading-relaxed text-dim">Thanks for reaching out — it&apos;s in my inbox now. I usually reply within 24 hours.</p>
              <button
                type="button"
                onClick={() => setStatus("idle")}
                className="btn btn-ghost mt-8 h-10 rounded-md px-4 text-sm"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="flex h-full flex-col rounded-xl border border-line bg-ink-2">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4 sm:px-7">
                <div>
                  <h2 className="font-medium">Send a message</h2>
                  <p className="text-sm text-dim">Goes straight to my inbox.</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs text-dim">
                  <Clock className="size-3.5" /> Replies within 24h
                </span>
              </header>

              <div className="flex-1 space-y-5 p-6 sm:p-7">
                {/* Honeypot for bots — hidden from people and screen readers */}
                <input name="company" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
                <div className="grid gap-5 sm:grid-cols-2">
                  <label className="space-y-1.5 text-sm">
                    <span className="text-paper/80">Your name</span>
                    <Input name="name" required maxLength={80} autoComplete="name" placeholder="Jane Doe" className={field} />
                  </label>
                  <label className="space-y-1.5 text-sm">
                    <span className="text-paper/80">Email</span>
                    <Input name="email" type="email" required maxLength={120} autoComplete="email" placeholder="jane@company.com" className={field} />
                  </label>
                </div>

                <div className="space-y-1.5 text-sm">
                  <span className="text-paper/80">What&apos;s this about?</span>
                  <QuerySelect value={type} onChange={setType} />
                </div>

                <label className="block space-y-1.5 text-sm">
                  <span className="flex items-baseline justify-between">
                    <span className="text-paper/80">Message</span>
                    <span className={`font-mono text-xs ${message.length > MAX * 0.9 ? "text-amber-300" : "text-dim"}`}>
                      {message.length.toLocaleString()} / {MAX.toLocaleString()}
                    </span>
                  </span>
                  <Textarea
                    name="message"
                    required
                    maxLength={MAX}
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={PLACEHOLDER[type]}
                    className="field-sizing-content max-h-80 min-h-28 resize-none rounded-md bg-ink"
                  />
                </label>

                {status === "error" && (
                  <p className="flex items-center gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">
                    <CircleAlert className="size-4 shrink-0" /> {error}
                  </p>
                )}
              </div>

              <footer className="flex flex-col-reverse gap-3 border-t border-line px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
                <p className="flex items-center gap-1.5 text-xs text-dim">
                  <ShieldCheck className="size-3.5 shrink-0" /> <span>Your details are only used to reply to you. <Link href="/privacy" className="underline underline-offset-4 hover:text-paper">Privacy</Link></span>
                </p>
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="btn btn-primary btn-magnetic h-11 rounded-md px-6"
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
              </footer>
            </form>
          )}
        </Reveal>
      </div>
    </section>
  );
}
