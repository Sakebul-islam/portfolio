"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import toast from "react-hot-toast";
import { ArrowUp, LoaderCircle, RefreshCw, Sparkles, Undo2, Wand2 } from "lucide-react";
import { SiGithub as Github } from "react-icons/si";
import { refreshGithub, saveKnowledge } from "@/app/admin/knowledge-actions";
import { expandKnowledge } from "@/app/admin/ai-actions";
import { SaveButton, inputCls } from "./fields";
import WebSources from "./WebSources";
import type { WebSource } from "@/app/admin/knowledge-actions";

const PROMPTS = [
  "Education — degree, institution, years",
  "Certifications & courses",
  "Skills I'm strongest at (and how I use them)",
  "Achievements, awards, numbers I'm proud of",
  "ThemeForest templates / client work I can mention",
  "What kind of role or projects I'm looking for",
  "Working style, values, how I collaborate",
  "Languages I speak",
  "Hobbies & interests I'm happy to share",
  "Things the AI should NOT talk about",
];

export default function KnowledgeEditor({
  initial,
  usingFile,
  github,
  sources,
}: {
  initial: string;
  usingFile: boolean;
  github: { at: string; repos: number; chars: number; source: "admin" | "file" };
  sources: WebSource[];
}) {
  const [state, action] = useActionState(saveKnowledge, undefined);
  const [text, setText] = useState(initial);
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [expanding, startExpand] = useTransition();
  const [undo, setUndo] = useState<string | null>(null);

  const expand = () =>
    startExpand(async () => {
      const t = toast.loading("Expanding with AI…");
      const r = await expandKnowledge({ note, existing: text });
      if (r.text) {
        setUndo(text);
        setText(r.text);
        setNote("");
        toast.success(`Merged ${r.added ?? 0} new line${r.added === 1 ? "" : "s"} — review, then Save`, { id: t, duration: 5000 });
      } else toast.error(r.error ?? "Failed", { id: t, duration: 6000 });
    });

  useEffect(() => {
    if (state?.error) toast.error(state.error);
    else if (state?.ok) toast.success("Saved — the AI uses it immediately");
  }, [state]);

  const insert = (heading: string) =>
    setText((t) => `${t.trimEnd()}${t.trim() ? "\n\n" : ""}${heading.split(" — ")[0].split(" (")[0]}: `);

  async function ask() {
    if (!q.trim() || asking) return;
    setAsking(true);
    setAnswer("");
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q }) });
      if (!res.ok || !res.body) {
        const out = await res.json().catch(() => ({}));
        throw new Error(out.error || `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        full += dec.decode(value, { stream: true });
        setAnswer(full);
      }
    } catch (err) {
      setAnswer(`⚠ ${(err as Error).message} — the public chat would fall back to its built-in answers.`);
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <form action={action} className="min-w-0 space-y-4 rounded-xl border border-line bg-ink-2 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-medium">About me — for the AI</h2>
            <p className="mt-0.5 text-sm text-dim">
              Plain sentences. Only write things that are true — the assistant repeats them to visitors. This is its most trusted source.
            </p>
          </div>
          {usingFile && <span className="rounded-full bg-sky-400/15 px-2 py-0.5 text-xs text-sky-300">Showing src/data/about-me.ts — save to manage it here</span>}
        </div>

        <div className="rounded-xl border border-volt/30 bg-gradient-to-br from-volt/[0.07] to-transparent p-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Wand2 className="size-4 text-volt" /> Quick add — expand with AI
          </p>
          <p className="mt-0.5 text-xs text-dim">
            Type a short note in any form (English or বাংলা). Gemini rewrites it into clear knowledge lines and merges them below — it never
            invents details; anything missing becomes a <code>TODO:</code> question for you.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && note.trim() && expand()}
              rows={2}
              maxLength={4000}
              placeholder="e.g. bsc cse hajee danesh univ 2022, love cricket & photography, want remote frontend role"
              className={`${inputCls} flex-1 resize-y`}
            />
            <button
              type="button"
              onClick={expand}
              disabled={expanding || note.trim().length < 3}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 self-end rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-50"
            >
              {expanding ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {expanding ? "Expanding…" : "Expand & merge"}
            </button>
          </div>
          {undo !== null && (
            <button type="button" onClick={() => (setText(undo), setUndo(null))} className="mt-2 inline-flex items-center gap-1 text-xs text-dim hover:text-paper">
              <Undo2 className="size-3.5" /> Undo AI changes
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PROMPTS.map((p) => (
            <button
              type="button"
              key={p}
              onClick={() => insert(p)}
              title={`Add a "${p}" line`}
              className="rounded-full border border-line px-2.5 py-1 text-xs text-dim transition hover:border-volt/40 hover:text-paper"
            >
              + {p.split(" — ")[0]}
            </button>
          ))}
        </div>

        <textarea
          name="knowledge"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={22}
          maxLength={30000}
          placeholder={"Birthday: 5 September 2000\nHometown: Dinajpur Sadar, Bangladesh — I live in Dhaka for work.\nEducation: …"}
          className={`${inputCls} resize-y font-mono leading-relaxed`}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs text-dim">
            {text.length.toLocaleString()} / 30,000 · lines starting with TODO are ignored
          </span>
          <SaveButton label="Save knowledge" />
        </div>
      </form>

      <aside className="min-w-0 space-y-6 xl:sticky xl:top-6 xl:self-start">
        <section className="space-y-3 rounded-xl border border-line bg-ink-2 p-5">
          <h2 className="flex items-center gap-2 font-medium">
            <Github className="size-4" /> GitHub data
          </h2>
          <p className="text-sm text-dim">
            {github.repos} repos · {Math.round(github.chars / 1000)}k characters · collected {github.at}
            {github.source === "file" ? " (from the repo file)" : ""}. README passwords/emails are stripped automatically.
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const t = toast.loading("Collecting public GitHub data…");
                const r = await refreshGithub();
                if (r.ok) toast.success(`Updated — ${r.repos} repos, ${r.readmes} READMEs`, { id: t });
                else toast.error(r.error ?? "Failed", { id: t });
              })
            }
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm transition hover:border-volt/40 disabled:opacity-50"
          >
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Refresh from GitHub
          </button>
        </section>

        <WebSources sources={sources} />

        <section className="space-y-3 rounded-xl border border-volt/25 bg-gradient-to-br from-volt/[0.06] to-ink-2 p-5">
          <h2 className="flex items-center gap-2 font-medium">
            <Sparkles className="size-4 text-volt" /> Test the AI
          </h2>
          <p className="text-sm text-dim">Save first, then ask what a visitor might ask.</p>
          <div className="flex gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), ask())}
              placeholder="e.g. Where did you study?"
              className={inputCls}
            />
            <button
              type="button"
              onClick={ask}
              disabled={asking || !q.trim()}
              aria-label="Ask"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-volt text-ink disabled:opacity-50"
            >
              {asking ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
            </button>
          </div>
          {answer && <p className="rounded-lg border border-line bg-ink p-3 text-sm leading-relaxed whitespace-pre-line">{answer}</p>}
        </section>
      </aside>
    </div>
  );
}
