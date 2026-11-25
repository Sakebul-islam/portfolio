"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import toast from "react-hot-toast";
import { ArrowUpRight, Check, LoaderCircle, Mail, MessageSquareText, Phone, Send, X } from "lucide-react";
import { queryLabel, type QueryType } from "@/lib/query-types";
import { useProfile } from "./SiteProvider";
import QuerySelect from "./QuerySelect";
import { LogoMark } from "./Logo";

const OPEN_EVENT = "contact-drawer:open";

/** Opens the contact sidebar from anywhere on the page, optionally about a specific project. */
export function openContactDrawer(project?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { project } }));
}

/** "Ask about this" button for a project card / case study. */
export function AskAboutButton({ project, className = "" }: { project: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => openContactDrawer(project)}
      aria-label={`Ask Sakebul about ${project}`}
      className={`btn btn-ghost h-10 rounded-full px-4 text-sm ${className}`}
    >
      <MessageSquareText aria-hidden className="size-4" /> Ask about this
    </button>
  );
}

const field = "h-11 w-full rounded-md border border-line bg-ink px-3 text-sm outline-none transition focus:border-volt/60";

/**
 * Client contact sidebar for /work and the case studies: a floating "Message me" button opens a panel
 * from the right with a short form. It posts to /api/contact (same inbox, email and rate limits as the
 * contact page). Project buttons open it with that project already mentioned.
 */
export default function ContactDrawer() {
  const profile = useProfile();
  const [open, setOpen] = useState(false);
  const [project, setProject] = useState<string | undefined>();
  const [type, setType] = useState<QueryType>("freelance");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const firstField = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const show = useCallback((about?: string) => {
    opener.current = document.activeElement as HTMLElement | null;
    setProject(about);
    setStatus("idle");
    setError("");
    setMessage((cur) => (about && !cur.trim() ? `Hi Sakebul, I saw ${about} on your site and I'd like something similar. ` : cur));
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    opener.current?.focus?.();
  }, []);

  useEffect(() => {
    const on = (e: Event) => show((e as CustomEvent<{ project?: string }>).detail?.project);
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, [show]);

  // Esc closes; the page behind doesn't scroll while the panel is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const t = setTimeout(() => firstField.current?.focus(), 350);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = prev;
      clearTimeout(t);
    };
  }, [open, close]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const body = { ...d, message: project ? `[About: ${project}]\n\n${d.message}` : d.message };
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatus("sent");
        setMessage("");
        form.reset();
        return;
      }
      if (out.fallback) {
        // Email isn't set up / busy: hand off to the visitor's mail app.
        const text = `${body.message}\n\n— ${d.name} (${d.email})`;
        window.location.href = `mailto:${profile.email}?subject=${encodeURIComponent(`${queryLabel(d.type)} — ${d.name}`)}&body=${encodeURIComponent(text)}`;
        setStatus("idle");
        return;
      }
      setError(out.error || "Something went wrong. Please try again.");
      setStatus("idle");
    } catch {
      setError("Network error — please check your connection and try again.");
      setStatus("idle");
    }
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(profile.email);
      toast.success("Email copied");
    } catch {
      toast.error("Couldn't copy — please select the email instead");
    }
  }

  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button
            type="button"
            onClick={() => show()}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ delay: 0.4 }}
            className="btn btn-light group fixed bottom-5 left-5 z-[75] h-12 rounded-full pr-5 pl-2 text-sm shadow-[0_14px_40px_-12px_rgba(0,0,0,.8)]"
            aria-haspopup="dialog"
          >
            {/* A dark chat badge reads clearly on the light button; the small green dot means "available". */}
            <span className="relative grid size-8 place-items-center rounded-full bg-ink text-volt">
              <MessageSquareText aria-hidden className="size-4" />
              {profile.available && (
                <span className="absolute -top-0.5 -right-0.5 flex size-3">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#16a34a] opacity-60" />
                  <span className="relative inline-flex size-3 rounded-full bg-[#16a34a] ring-2 ring-paper" />
                </span>
              )}
            </span>
            Message me
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="backdrop"
              className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={close}
              aria-hidden
            />
            <motion.aside
              key="panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="contact-drawer-title"
              className="fixed inset-y-0 right-0 z-[95] flex w-full max-w-md flex-col border-l border-line bg-ink-2 shadow-[-30px_0_80px_-20px_rgba(0,0,0,.9)]"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
            >
              <header className="flex items-center justify-between gap-3 border-b border-line p-5">
                <div className="flex min-w-0 items-center gap-3">
                  <LogoMark className="size-10" />
                  <div className="min-w-0">
                    <p id="contact-drawer-title" className="font-medium">
                      Talk to {profile.name.split(" ")[0]}
                    </p>
                    <p className="truncate text-xs text-dim">{profile.available ? profile.availableText : profile.role}</p>
                  </div>
                </div>
                <button type="button" onClick={close} aria-label="Close" className="btn btn-ghost size-10 shrink-0 rounded-full">
                  <X className="size-4" />
                </button>
              </header>

              <div data-lenis-prevent className="flex-1 overflow-y-auto p-5">
                {status === "sent" ? (
                  <div className="grid h-full place-items-center text-center">
                    <div>
                      <span className="mx-auto grid size-14 place-items-center rounded-full bg-volt/15 text-volt">
                        <Check className="size-7" />
                      </span>
                      <p className="mt-5 text-xl font-medium">Message sent</p>
                      <p className="mt-2 text-sm text-dim">Thanks — I&apos;ll reply to your email soon, usually within a day.</p>
                      <button type="button" onClick={close} className="btn btn-ghost mt-6 h-10 rounded-full px-5 text-sm">
                        Back to the work
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={onSubmit} className="space-y-4">
                    {project && (
                      <p className="rounded-md border border-volt/25 bg-volt/[0.07] px-3 py-2 text-xs text-volt">
                        About: <span className="font-medium">{project}</span>
                      </p>
                    )}
                    {/* Honeypot: real visitors never see or fill this. */}
                    <input type="text" name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-dim">Your name</span>
                      <input ref={firstField} name="name" required maxLength={80} autoComplete="name" className={field} />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-dim">Email</span>
                      <input name="email" type="email" required maxLength={120} autoComplete="email" className={field} />
                    </label>
                    <div>
                      <span className="mb-1.5 block text-xs text-dim">What is it about?</span>
                      <QuerySelect value={type} onChange={setType} />
                    </div>
                    <label className="block">
                      <span className="mb-1.5 block text-xs text-dim">Message</span>
                      <textarea
                        name="message"
                        required
                        maxLength={3800}
                        rows={6}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="What are you building, and when do you need it?"
                        className={`${field} h-auto py-2.5 leading-relaxed`}
                      />
                    </label>
                    {error && (
                      <p role="alert" className="text-sm text-red-400">
                        {error}
                      </p>
                    )}
                    <button type="submit" disabled={status === "sending"} className="btn btn-primary h-11 w-full rounded-md text-sm">
                      {status === "sending" ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                      {status === "sending" ? "Sending…" : "Send message"}
                    </button>
                  </form>
                )}
              </div>

              <footer className="space-y-2 border-t border-line p-5 text-sm">
                <p className="label !text-[0.65rem]">Or reach me directly</p>
                <button type="button" onClick={copyEmail} className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-dim transition hover:bg-ink-3 hover:text-paper">
                  <Mail className="size-4 shrink-0" /> <span className="truncate">{profile.email}</span>
                </button>
                {profile.phone && (
                  <a href={profile.phoneHref} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-dim transition hover:bg-ink-3 hover:text-paper">
                    <Phone className="size-4 shrink-0" /> {profile.phone}
                  </a>
                )}
                {profile.resume && (
                  <a href={profile.resume} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-md px-2 py-1.5 text-dim transition hover:bg-ink-3 hover:text-paper">
                    <ArrowUpRight className="size-4 shrink-0" /> Résumé
                  </a>
                )}
              </footer>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
