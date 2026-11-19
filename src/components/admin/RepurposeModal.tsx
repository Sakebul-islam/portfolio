"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import toast from "react-hot-toast";
import { CircleAlert, Copy, CopyCheck, ExternalLink, LoaderCircle, Megaphone, RefreshCw, X } from "lucide-react";
import { repurposePost, type Repurposed } from "@/app/admin/repurpose-actions";
import { inputCls } from "./fields";

type Source = { title: string; excerpt: string; content: string; slug: string };
type Tab = "linkedin" | "x" | "facebook";

const TABS: { id: Tab; label: string }[] = [
  { id: "linkedin", label: "LinkedIn" },
  { id: "x", label: "X thread" },
  { id: "facebook", label: "Facebook" },
];
const LINKEDIN_MAX = 3000;
const TWEET_MAX = 280;
const LINKEDIN_URL = "https://www.linkedin.com/feed/?shareActive=true";
const X_URL = "https://x.com/compose/post";
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const ghostBtn =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-dim transition hover:border-paper/30 hover:text-paper disabled:opacity-40";
const primaryLink = "inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink";

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy — select the text and copy it manually"),
  );

function Counter({ n, max, hint }: { n: number; max?: number; hint?: string }) {
  const over = max !== undefined && n > max;
  return (
    <span className={`font-mono text-xs tabular-nums ${over ? "font-medium text-red-400" : "text-dim"}`} aria-live={over ? "polite" : undefined}>
      {n.toLocaleString()}
      {max !== undefined && ` / ${max.toLocaleString()}`}
      {over ? " — too long" : hint ? ` · ${hint}` : ""}
    </span>
  );
}

/** "Repurpose for social" button + modal: turns the post into a LinkedIn post, an X thread and a Facebook post. */
export function RepurposeButton({ published = true, ...src }: Source & { published?: boolean }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false); // portal target exists only after the first click
  const [draft, setDraft] = useState<Repurposed | null>(null);
  const [genKey, setGenKey] = useState("");
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const srcKey = JSON.stringify([src.title, src.excerpt, src.content, src.slug]);

  function generate() {
    const key = srcKey;
    const input = { title: src.title, excerpt: src.excerpt, content: src.content, slug: src.slug };
    setError("");
    start(async () => {
      const r = await repurposePost(input);
      if (r.result) {
        setDraft(r.result);
        setGenKey(key);
        setEdited(false);
      } else {
        setError(r.error ?? "Something went wrong — please try again.");
        if (draft) toast.error(r.error ?? "Couldn't regenerate", { duration: 7000 });
      }
    });
  }

  function openModal() {
    setMounted(true);
    setOpen(true);
    if (!draft && !pending) generate();
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-iris/40 bg-iris/10 px-4 text-sm text-iris transition hover:bg-iris hover:text-ink"
      >
        <Megaphone className="size-4" /> Repurpose for social
      </button>
      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && (
              <RepurposeModal
                source={src}
                published={published}
                draft={draft}
                stale={Boolean(draft) && genKey !== srcKey}
                error={error}
                pending={pending}
                onChange={(d) => {
                  setDraft(d);
                  setEdited(true);
                }}
                onRegenerate={async () => {
                  if (
                    edited &&
                    !(await confirmDialog({
                      title: "Regenerate and replace your edits?",
                      message: "Your changes to these drafts will be lost.",
                      confirmLabel: "Regenerate",
                      tone: "danger",
                      icon: "warning",
                    }))
                  )
                    return;
                  generate();
                }}
                onClose={() => setOpen(false)}
              />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

export default function RepurposeModal({
  source,
  published,
  draft,
  stale,
  error,
  pending,
  onChange,
  onRegenerate,
  onClose,
}: {
  source: Source;
  published: boolean;
  draft: Repurposed | null;
  stale: boolean;
  error: string;
  pending: boolean;
  onChange: (d: Repurposed) => void;
  onRegenerate: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("linkedin");
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const uid = useId();

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", handler);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  const tweets = draft?.xThread ?? [];
  const setTweet = (i: number, v: string) => draft && onChange({ ...draft, xThread: tweets.map((t, j) => (j === i ? v : t)) });
  const loading = pending && !draft;

  return (
    <motion.div
      className="fixed inset-0 z-[95] grid place-items-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
        className="flex max-h-[92svh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-ink-2 shadow-2xl"
      >
        <header className="flex items-start gap-3 border-b border-line p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-iris/15 text-iris">
            <Megaphone className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={`${uid}-title`} className="font-medium">
              Repurpose for social
            </h2>
            <p className="truncate text-sm text-dim">{source.title || "Untitled post"}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-lg text-dim hover:bg-ink-3 hover:text-paper">
            <X className="size-4" />
          </button>
        </header>

        {(!source.slug || !published || stale) && (
          <div className="space-y-1 border-b border-line bg-amber-400/[0.06] px-5 py-2.5 text-xs text-amber-200">
            {!source.slug ? (
              <p className="flex items-center gap-1.5">
                <CircleAlert className="size-3.5 shrink-0" /> This post has no slug yet — the link will be missing until you save it.
              </p>
            ) : (
              !published && (
                <p className="flex items-center gap-1.5">
                  <CircleAlert className="size-3.5 shrink-0" /> This post isn&apos;t published yet — the link will only work once it&apos;s saved and published.
                </p>
              )
            )}
            {stale && (
              <p className="flex items-center gap-1.5">
                <CircleAlert className="size-3.5 shrink-0" /> The post changed since these were written — regenerate to include your edits.
              </p>
            )}
          </div>
        )}

        <div role="tablist" aria-label="Network" className="flex gap-1 border-b border-line px-4 pt-3">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              id={`${uid}-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls={`${uid}-panel`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
                setTab(next.id);
                document.getElementById(`${uid}-tab-${next.id}`)?.focus();
              }}
              className={`-mb-px rounded-t-lg border-b-2 px-3.5 py-2 text-sm transition ${
                tab === t.id ? "border-volt text-paper" : "border-transparent text-dim hover:text-paper"
              }`}
            >
              {t.label}
              {t.id === "x" && tweets.length > 0 && <span className="ml-1.5 font-mono text-xs text-dim">{tweets.length}</span>}
            </button>
          ))}
        </div>

        <div
          id={`${uid}-panel`}
          role="tabpanel"
          aria-labelledby={`${uid}-tab-${tab}`}
          aria-busy={pending}
          data-lenis-prevent
          className="min-h-[300px] flex-1 overflow-y-auto p-5"
        >
          {loading ? (
            <div aria-label="Writing your social posts…" className="space-y-3">
              <p className="flex items-center gap-2 text-sm text-dim">
                <LoaderCircle className="size-4 animate-spin text-volt" /> Writing LinkedIn, X and Facebook versions… this takes ~10–30 seconds.
              </p>
              <div className="h-4 w-3/4 animate-pulse rounded bg-ink-3" />
              <div className="h-4 w-full animate-pulse rounded bg-ink-3" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-ink-3" />
              <div className="h-24 w-full animate-pulse rounded-lg bg-ink-3" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-ink-3" />
              <div className="h-16 w-full animate-pulse rounded-lg bg-ink-3" />
            </div>
          ) : !draft ? (
            <div className="grid place-items-center gap-3 py-12 text-center">
              <CircleAlert className="size-7 text-red-400" />
              <p className="max-w-md text-sm text-dim">{error || "Nothing generated yet."}</p>
              <button type="button" onClick={onRegenerate} className={primaryLink}>
                <RefreshCw className="size-4" /> Try again
              </button>
            </div>
          ) : (
            <div className={`transition ${pending ? "pointer-events-none opacity-50" : ""}`}>
              {tab === "linkedin" && (
                <div className="space-y-2">
                  <textarea
                    aria-label="LinkedIn post"
                    value={draft.linkedin}
                    onChange={(e) => onChange({ ...draft, linkedin: e.target.value })}
                    rows={18}
                    className={`${inputCls} resize-y leading-relaxed`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Counter n={draft.linkedin.length} max={LINKEDIN_MAX} hint="sweet spot 900–1,300" />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => copy(draft.linkedin, "LinkedIn post")} className={ghostBtn}>
                        <Copy className="size-3.5" /> Copy
                      </button>
                      <a
                        href={LINKEDIN_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => copy(draft.linkedin, "LinkedIn post")}
                        className={primaryLink}
                      >
                        Open LinkedIn <ExternalLink className="size-3.5" />
                      </a>
                    </div>
                  </div>
                  <p className="text-xs text-dim">Opening LinkedIn copies the post first — just paste it into the composer.</p>
                </div>
              )}

              {tab === "x" && (
                <div className="space-y-3">
                  <ol className="space-y-3">
                    {tweets.map((t, i) => (
                      <li key={i} className="rounded-xl border border-line bg-ink p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="font-mono text-xs text-dim">
                            Tweet {i + 1} of {tweets.length}
                          </span>
                          <div className="flex items-center gap-2">
                            <Counter n={t.length} max={TWEET_MAX} />
                            <button
                              type="button"
                              onClick={() => copy(t, `Tweet ${i + 1}`)}
                              aria-label={`Copy tweet ${i + 1}`}
                              className="grid size-7 place-items-center rounded-md text-dim hover:bg-ink-3 hover:text-paper"
                            >
                              <Copy className="size-3.5" />
                            </button>
                          </div>
                        </div>
                        <textarea
                          aria-label={`Tweet ${i + 1}`}
                          value={t}
                          onChange={(e) => setTweet(i, e.target.value)}
                          rows={4}
                          className={`${inputCls} resize-y leading-relaxed ${t.length > TWEET_MAX ? "border-red-400/60" : ""}`}
                        />
                      </li>
                    ))}
                  </ol>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button type="button" onClick={() => copy(tweets.join("\n\n"), "Thread")} className={ghostBtn}>
                      <CopyCheck className="size-3.5" /> Copy all
                    </button>
                    <a href={X_URL} target="_blank" rel="noopener noreferrer" onClick={() => tweets[0] && copy(tweets[0], "Tweet 1")} className={primaryLink}>
                      Open X <ExternalLink className="size-3.5" />
                    </a>
                  </div>
                  <p className="text-xs text-dim">Opening X copies tweet 1 — post it, then reply with the next tweets (or use + in the composer).</p>
                </div>
              )}

              {tab === "facebook" && (
                <div className="space-y-2">
                  <textarea
                    aria-label="Facebook post"
                    value={draft.facebook}
                    onChange={(e) => onChange({ ...draft, facebook: e.target.value })}
                    rows={10}
                    className={`${inputCls} resize-y leading-relaxed`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Counter n={draft.facebook.length} hint="aim for 300–600" />
                    <button type="button" onClick={() => copy(draft.facebook, "Facebook post")} className={ghostBtn}>
                      <Copy className="size-3.5" /> Copy
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-4">
          <span className="text-xs text-dim">AI drafts — check facts and tone before posting.</span>
          <button type="button" disabled={pending} onClick={onRegenerate} className={ghostBtn}>
            {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} {pending ? "Writing…" : "Regenerate"}
          </button>
        </footer>
      </motion.div>
    </motion.div>
  );
}
