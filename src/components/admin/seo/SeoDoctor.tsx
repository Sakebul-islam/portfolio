"use client";
import { useMemo, useState } from "react";
import { CircleAlert, Info, Stethoscope, TriangleAlert } from "lucide-react";
import { needsWork, type AuditSummary, type PostAudit, type Severity } from "@/lib/seo-audit";
import ScoreRing from "./ScoreRing";
import SeoPostRow from "./SeoPostRow";

type Filter = "all" | "work" | "good";

const SEV_ICON: Record<Severity, { icon: typeof Info; cls: string }> = {
  error: { icon: CircleAlert, cls: "text-red-300" },
  warn: { icon: TriangleAlert, cls: "text-amber-300" },
  info: { icon: Info, cls: "text-iris" },
};

const card = "rounded-2xl border border-line bg-ink-2 p-5";

export default function SeoDoctor({ audits, summary, hasAi }: { audits: PostAudit[]; summary: AuditSummary; hasAi: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const shown = useMemo(() => audits.filter((a) => (filter === "all" ? true : filter === "work" ? needsWork(a) : !needsWork(a))), [audits, filter]);
  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (!audits.length)
    return (
      <div className="rounded-xl border border-dashed border-line p-10 text-center text-dim">
        <Stethoscope className="mx-auto mb-3 size-6" /> No posts yet — write one and come back for a check-up.
      </div>
    );

  const maxCount = Math.max(1, ...summary.common.map((c) => c.count));

  return (
    <div className="space-y-6 pb-16">
      {/* ───────── Summary ───────── */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          <div className={`${card} flex items-center gap-4`}>
            <ScoreRing score={summary.average} size={64} label={`Average SEO score ${summary.average} out of 100`} />
            <div>
              <p className="label">Average score</p>
              <p className="mt-1 text-sm text-dim">across {summary.total} posts</p>
            </div>
          </div>
          <div className={card}>
            <p className="label">Need attention</p>
            <p className={`mt-2 text-3xl font-medium tracking-tight ${summary.needsWork ? "text-amber-300" : "text-volt"}`}>{summary.needsWork}</p>
            <p className="mt-1 text-xs text-dim">score under 80 or an error</p>
          </div>
          <div className={card}>
            <p className="label">In good shape</p>
            <p className="mt-2 text-3xl font-medium tracking-tight text-volt">{summary.good}</p>
            <p className="mt-1 text-xs text-dim">score 80+ and no errors</p>
          </div>
        </div>

        <div className={card}>
          <p className="label">Most common issues</p>
          {summary.common.length ? (
            <ul className="mt-3 space-y-2.5">
              {summary.common.map((c) => {
                const s = SEV_ICON[c.severity];
                return (
                  <li key={c.id} className="text-sm">
                    <div className="flex items-center gap-2">
                      <s.icon className={`size-3.5 shrink-0 ${s.cls}`} aria-hidden />
                      <span className="flex-1 truncate">{c.label}</span>
                      <span className="font-mono text-xs text-dim">
                        {c.count} post{c.count === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-3" aria-hidden>
                      <div className="h-full rounded-full bg-paper/30" style={{ width: `${(c.count / maxCount) * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-volt">No issues anywhere — nice work.</p>
          )}
        </div>
      </div>

      {/* ───────── Filter ───────── */}
      <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Filter posts">
        {(
          [
            ["all", "All", audits.length],
            ["work", "Needs work", summary.needsWork],
            ["good", "Good", summary.good],
          ] as const
        ).map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`rounded-lg border px-3 py-1.5 transition ${filter === id ? "border-volt/50 bg-volt/10 text-paper" : "border-line text-dim hover:text-paper"}`}
          >
            {label} <span className="ml-1 font-mono text-xs text-dim">{n}</span>
          </button>
        ))}
        <span className="ml-auto text-xs text-dim">Worst first</span>
      </div>

      {/* ───────── Posts ───────── */}
      {shown.length ? (
        <ul className="space-y-2.5">
          {shown.map((a) => (
            <SeoPostRow key={a.id} audit={a} open={open.has(a.id)} onToggle={() => toggle(a.id)} hasAi={hasAi} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-dim">
          {filter === "work" ? "Every post is in good shape." : "No posts in good shape yet — open one above to see what to fix."}
        </p>
      )}
    </div>
  );
}
