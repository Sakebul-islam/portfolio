"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, RotateCcw, Sparkles, X } from "lucide-react";
import { profile as staticProfile } from "@/lib/data";
import { useProfile } from "./SiteProvider";
import { LogoMark } from "./Logo";

type Link = { label: string; href: string };
type Msg = { role: "user" | "assistant"; text: string; link?: Link; pending?: boolean };

/** Fire from anywhere (e.g. a hero button) to open the chat, optionally with a question. */
export function openChat(question?: string) {
  window.dispatchEvent(new CustomEvent("ask:open", { detail: question }));
}

/* ── Offline answers: used only when the AI isn't configured or fails ── */
const local: { keys: string[]; text: string; link: Link }[] = [
  {
    keys: ["project", "built", "portfolio", "show", "roommate", "gearup", "dinevo", "eduflow"],
    text: "My recent full-stack apps: RoomMate Hub (rooms and roommates, Next.js + Node.js + PostgreSQL + Stripe), GearUp (gear rentals with date-range booking), Dinevo (restaurant ordering on NestJS + Next.js) and EduFlow LMS. I've also shipped premium website templates on ThemeForest.",
    link: { label: "See the work", href: "/work" },
  },
  {
    keys: ["experience", "job", "work", "unlocklive", "themeforest", "envato", "template", "company", "currently"],
    text: "I'm a full-stack developer at Unlocklive IT Limited in Mirpur, Dhaka (job title: Mid-level Frontend Developer), full-time since April 2024. There I've built Next.js dashboards and Node.js, Express, PostgreSQL and Redis APIs for products like Muckard and PostGhost, plus premium ThemeForest templates.",
    link: { label: "See my experience", href: "/#experience" },
  },
  {
    keys: ["stack", "tech", "tool", "skill", "language", "react", "next"],
    text: "Front end: React, Next.js, TypeScript and Tailwind. Back end: Node.js, Express, NestJS, PostgreSQL with Prisma, TypeORM or Drizzle, Redis and Stripe. I'm currently going deeper on Docker, CI/CD and AI systems with LangChain.",
    link: { label: "About me", href: "/about" },
  },
  {
    keys: ["learn", "ai", "bootcamp", "study"],
    text: "I'm working through an AI-driven software engineering program: TypeScript, scalable backends, databases, a full SaaS build, Docker & CI/CD, and production AI systems with RAG and agents.",
    link: { label: "What I'm learning", href: "/#learning" },
  },
  {
    keys: ["hire", "contact", "email", "available", "freelance", "talk", "salary", "rate"],
    text: `Yes — I'm open to new opportunities. The fastest way to reach me is %EMAIL%.`,
    link: { label: "Get in touch", href: "/#contact" },
  },
];

let EMAIL = staticProfile.email;
const fill = (t: string) => t.replaceAll("%EMAIL%", EMAIL);

function localAnswer(q: string): Msg {
  const s = q.toLowerCase();
  const hit = local.find((x) => x.keys.some((k) => s.includes(k)));
  return hit
    ? { role: "assistant", text: fill(hit.text), link: hit.link }
    : {
        role: "assistant",
        text: fill(`I can tell you about my projects, experience, stack or what I'm learning — or email me at %EMAIL% and I'll answer personally.`),
        link: { label: "Contact", href: "/#contact" },
      };
}

/** Pick a "jump to section" link based on what the reply talks about. */
function linkFor(text: string): Link | undefined {
  const t = text.toLowerCase();
  if (/unlocklive|themeforest|experience section|(jr\.|mid-level) frontend/.test(t)) return { label: "See my experience", href: "/#experience" };
  if (/roommate|gearup|dinevo|eduflow|skillup|kola|martaxo|work section|project/.test(t)) return { label: "See the work", href: "/work" };
  if (/bootcamp|learning section|langchain|rag\b/.test(t)) return { label: "What I'm learning", href: "/#learning" };
  if (/email|hire|contact|opportunit/.test(t)) return { label: "Get in touch", href: "/#contact" };
  return undefined;
}

const chips = ["What have you built?", "Where do you work?", "What's your stack?", "Can I hire you?"];

export default function ChatWidget() {
  EMAIL = useProfile().email;
  const [open, setOpen] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [q, setQ] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const msgsRef = useRef<Msg[]>([]);
  msgsRef.current = msgs;
  const busyRef = useRef(false);

  const update = (fn: (last: Msg) => Msg) => setMsgs((m) => [...m.slice(0, -1), fn(m[m.length - 1])]);

  const ask = useCallback(async (question: string) => {
    const text = question.trim();
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setQ("");

    const history = msgsRef.current.filter((m) => !m.pending).map(({ role, text }) => ({ role, text }));
    setMsgs((m) => [...m, { role: "user", text }, { role: "assistant", text: "", pending: true }]);

    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, history }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error(String(res.status));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
        update((last) => ({ ...last, text: full }));
      }
      if (!full.trim()) throw new Error("empty");
      update((last) => ({ ...last, text: full.trim(), pending: false, link: linkFor(full) }));
    } catch (err) {
      if ((err as Error).name !== "AbortError") update(() => localAnswer(text));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  // Open from anywhere: openChat("question?")
  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen(true);
      setNudge(false);
      const question = (e as CustomEvent<string | undefined>).detail;
      if (question) ask(question);
    };
    window.addEventListener("ask:open", onOpen);
    return () => window.removeEventListener("ask:open", onOpen);
  }, [ask]);

  // A one-time "Ask my AI" nudge a few seconds after load.
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem("ask-nudge") === "1";
    } catch {}
    if (seen) return;
    const t = setTimeout(() => setNudge(true), 5000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => input.current?.focus(), 250);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  useEffect(() => () => abort.current?.abort(), []);

  function dismissNudge() {
    setNudge(false);
    try {
      localStorage.setItem("ask-nudge", "1");
    } catch {}
  }

  return (
    <>
      {/* ── Pop-up panel ── */}
      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog"
            aria-label="Chat with Sakebul's AI assistant"
            initial={{ opacity: 0, y: 24, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.92 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            style={{ transformOrigin: "bottom right" }}
            className="fixed inset-x-3 top-20 bottom-24 z-[80] flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-ink-2/95 shadow-[0_30px_80px_-20px_rgba(0,0,0,.9)] backdrop-blur-xl sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-24 sm:h-[min(580px,calc(100vh-8rem))] sm:w-[380px]"
          >
            {/* header */}
            <header className="relative flex items-center gap-3 border-b border-line px-4 py-3.5">
              <span aria-hidden className="absolute -top-10 -left-10 size-28 rounded-full bg-volt/15 blur-2xl" />
              <LogoMark className="relative size-9" />
              <div className="relative flex-1 leading-tight">
                <p className="text-sm font-medium">Sakebul&apos;s AI</p>
                <p className="flex items-center gap-1.5 text-xs text-dim">
                  <span className="size-1.5 rounded-full bg-volt" /> Answers about my work · Gemini ·
                  <Link href="/privacy" className="underline underline-offset-4 hover:text-paper">Privacy</Link>
                </p>
              </div>
              {msgs.length > 0 && (
                <button
                  onClick={() => {
                    abort.current?.abort();
                    busyRef.current = false;
                    setBusy(false);
                    setMsgs([]);
                  }}
                  aria-label="New chat"
                  title="New chat"
                  className="relative grid size-8 place-items-center rounded-lg text-dim transition hover:bg-ink-3 hover:text-paper"
                >
                  <RotateCcw className="size-4" />
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                aria-label="Close chat"
                className="relative grid size-8 place-items-center rounded-lg text-dim transition hover:bg-ink-3 hover:text-paper"
              >
                <X className="size-4" />
              </button>
            </header>

            {/* messages */}
            <div ref={scroller} data-lenis-prevent className="flex-1 space-y-4 overflow-y-auto px-4 py-5 text-sm" aria-live="polite">
              <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-ink-3 px-3.5 py-2.5 leading-relaxed">
                Hi! I&apos;m Sakebul&apos;s AI assistant. Ask me about my projects, my job at Unlocklive, my stack or
                what I&apos;m learning.
              </div>

              {msgs.length === 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {chips.map((c) => (
                    <button
                      key={c}
                      onClick={() => ask(c)}
                      className="rounded-full border border-line px-3 py-1.5 text-xs text-dim transition hover:border-volt/50 hover:text-paper"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}

              {msgs.map((m, i) =>
                m.role === "user" ? (
                  <p key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-volt px-3.5 py-2 text-ink">
                    {m.text}
                  </p>
                ) : (
                  <div key={i} className="max-w-[90%] rounded-2xl rounded-tl-sm bg-ink-3 px-3.5 py-2.5">
                    {m.pending && !m.text ? (
                      <span className="flex items-center gap-1 py-1" aria-label="Thinking">
                        {[0, 1, 2].map((d) => (
                          <span key={d} className="size-1.5 animate-bounce rounded-full bg-volt" style={{ animationDelay: `${d * 0.15}s` }} />
                        ))}
                      </span>
                    ) : (
                      <p className={`leading-relaxed whitespace-pre-line ${m.pending ? "caret" : ""}`}>{m.text}</p>
                    )}
                    {m.link && (
                      <Link
                        href={m.link.href}
                        onClick={() => setOpen(false)}
                        className="mt-2 inline-block text-xs text-volt underline-offset-4 hover:underline"
                      >
                        {m.link.label} →
                      </Link>
                    )}
                  </div>
                ),
              )}
            </div>

            {/* input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(q);
              }}
              className="flex items-center gap-2 border-t border-line p-3"
            >
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={msgs.length ? "Ask a follow-up…" : "Ask me anything…"}
                aria-label="Your question"
                maxLength={400}
                className="h-11 flex-1 rounded-xl border border-line bg-ink px-3.5 text-sm outline-none transition placeholder:text-dim focus:border-volt/60"
              />
              <button
                aria-label="Send"
                disabled={busy || !q.trim()}
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-volt text-ink transition hover:scale-105 disabled:opacity-40 disabled:hover:scale-100"
              >
                <ArrowUp className="size-4" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* ── Nudge bubble ── */}
      <AnimatePresence>
        {nudge && !open && (
          <motion.button
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.9 }}
            onClick={() => {
              dismissNudge();
              setOpen(true);
            }}
            className="fixed right-5 bottom-[5.5rem] z-[80] max-w-[15rem] rounded-2xl rounded-br-sm border border-line bg-ink-2/95 px-4 py-3 text-left text-sm shadow-xl backdrop-blur"
          >
            <span className="block font-medium">👋 Got a question?</span>
            <span className="text-dim">Ask my AI about my work, stack or availability.</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* ── Launcher ── */}
      <button
        onClick={() => {
          dismissNudge();
          setOpen((o) => !o);
        }}
        aria-label={open ? "Close chat" : "Ask my AI"}
        aria-expanded={open}
        className="btn btn-primary btn-magnetic group fixed right-5 bottom-5 z-[80] h-14 rounded-full pr-5 pl-4"
      >
        {!open && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-volt/40 [animation-duration:2.5s]" />}
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={open ? "x" : "s"}
            initial={{ rotate: -90, opacity: 0 }}
            animate={{ rotate: 0, opacity: 1 }}
            exit={{ rotate: 90, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="relative"
          >
            {open ? <X className="size-5" /> : <Sparkles className="size-5" />}
          </motion.span>
        </AnimatePresence>
        <span className="relative text-sm font-medium">{open ? "Close" : "Ask my AI"}</span>
      </button>
    </>
  );
}
