"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useState, useTransition } from "react";
import toast from "react-hot-toast";
import { ExternalLink, Globe, LoaderCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { addWebSource, refreshWebSources, removeWebSource, type WebSource } from "@/app/admin/knowledge-actions";
import { inputCls } from "./fields";

const IDEAS = ["Your old portfolio", "ThemeForest author page", "dev.to / Medium / Hashnode", "Stack Overflow profile", "Behance / Dribbble", "Personal blog"];
const BLOCKED = ["LinkedIn", "Facebook", "Instagram", "X"];

export default function WebSources({ sources }: { sources: WebSource[] }) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const add = () =>
    start(async () => {
      const t = toast.loading("Reading the page…");
      const r = await addWebSource(url, label);
      if (r.ok) {
        toast.success(r.ai ? "Added — facts extracted with AI" : "Added (AI busy — stored a text excerpt; refresh later to summarise)", { id: t, duration: 5000 });
        setUrl("");
        setLabel("");
      } else toast.error(r.error ?? "Failed", { id: t, duration: 7000 });
    });

  const refresh = (only?: string) =>
    start(async () => {
      const t = toast.loading(only ? "Refreshing…" : "Refreshing all sources…");
      const r = await refreshWebSources(only);
      if (r.ok) {
        if (r.failed?.length) toast.error(`Updated ${r.updated}; failed: ${r.failed.join(" · ")}`, { id: t, duration: 8000 });
        else toast.success(`Updated ${r.updated} source${r.updated === 1 ? "" : "s"}`, { id: t });
      } else toast.error(r.error ?? "Failed", { id: t });
    });

  return (
    <section className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            <Globe className="size-4" /> Web sources
          </h2>
          <p className="mt-0.5 text-sm text-dim">Public pages about you. The AI reads them and keeps the facts.</p>
        </div>
        {sources.length > 0 && (
          <button
            type="button"
            disabled={pending}
            onClick={() => refresh()}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm text-dim hover:text-paper disabled:opacity-50"
          >
            <RefreshCw className={`size-4 ${pending ? "animate-spin" : ""}`} /> Refresh all
          </button>
        )}
      </div>

      <div className="space-y-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://themeforest.net/user/your-name" className={inputCls} />
        <div className="flex gap-2">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (optional)" className={inputCls} />
          <button
            type="button"
            onClick={add}
            disabled={pending || !url.trim()}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-50"
          >
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />} Add
          </button>
        </div>
        <p className="text-xs text-dim">
          Ideas: {IDEAS.join(" · ")}. <span className="text-amber-300/90">{BLOCKED.join(", ")} block automated reading</span> — paste
          your About text into Quick add instead.
        </p>
      </div>

      {sources.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {sources.map((s) => (
            <li key={s.url} className="p-3 text-sm">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setOpen(open === s.url ? null : s.url)} className="min-w-0 flex-1 truncate text-left font-medium hover:text-volt">
                  {s.label}
                </button>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] ${s.ai ? "bg-volt/15 text-volt" : "bg-amber-400/10 text-amber-300"}`}>
                  {s.ai ? "AI summary" : "Excerpt"}
                </span>
                <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label="Open page" className="text-dim hover:text-paper">
                  <ExternalLink className="size-3.5" />
                </a>
                <button type="button" disabled={pending} onClick={() => refresh(s.url)} aria-label="Refresh" className="text-dim hover:text-paper disabled:opacity-50">
                  <RefreshCw className="size-3.5" />
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={async () => {
                    const ok = await confirmDialog({ title: `Remove “${s.label}”?`, message: "Its summary is removed from the AI's knowledge.", confirmLabel: "Remove", tone: "danger" });
                    if (ok) start(async () => void (await removeWebSource(s.url), toast.success("Removed")));
                  }}
                  aria-label="Remove"
                  className="text-dim hover:text-red-400 disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-dim">
                {s.url.replace(/^https:\/\//, "")} · read {s.fetchedAt}
              </p>
              {open === s.url && (
                <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-ink p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap text-paper/85">{s.summary}</pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
