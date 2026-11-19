"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Info,
  Link2,
  LoaderCircle,
  PenLine,
  ShieldQuestion,
  Sparkles,
  TriangleAlert,
  Unlink,
  X,
} from "lucide-react";
import { addRelatedLinks, applyMeta, checkOutboundLinks, proposeMeta, type LinkCheck, type MetaProposal } from "@/app/admin/seo-actions";
import type { Issue, PostAudit, Severity } from "@/lib/seo-audit";
import { inputCls } from "../fields";
import ScoreRing from "./ScoreRing";

const SEV: Record<Severity, { icon: typeof Info; cls: string; label: string }> = {
  error: { icon: CircleAlert, cls: "text-red-300", label: "Error" },
  warn: { icon: TriangleAlert, cls: "text-amber-300", label: "Warning" },
  info: { icon: Info, cls: "text-iris", label: "Tip" },
};

const STATUS: Record<PostAudit["status"], string> = {
  published: "bg-volt/15 text-volt",
  scheduled: "border border-volt/40 text-volt",
  draft: "bg-ink-3 text-dim",
};

const btn = "inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-paper/90 transition hover:border-paper/25 hover:text-paper disabled:opacity-60";

function counts(issues: Issue[]) {
  const n = (s: Severity) => issues.filter((i) => i.severity === s).length;
  const parts = [
    [n("error"), "error", "errors"],
    [n("warn"), "warning", "warnings"],
    [n("info"), "tip", "tips"],
  ] as const;
  return parts
    .filter(([c]) => c)
    .map(([c, one, many]) => `${c} ${c === 1 ? one : many}`)
    .join(" · ");
}

export default function SeoPostRow({ audit, open, onToggle, hasAi }: { audit: PostAudit; open: boolean; onToggle: () => void; hasAi: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"ai" | "apply" | "related" | "links" | null>(null);
  const [, startTransition] = useTransition();
  const [proposal, setProposal] = useState<MetaProposal | null>(null);
  const [links, setLinks] = useState<{ results: LinkCheck[]; total: number } | null>(null);
  const panelId = `seo-${audit.id}`;
  const hasRelated = audit.issues.some((i) => i.id === "no-internal-link");

  async function run<T>(kind: NonNullable<typeof busy>, fn: () => Promise<T>) {
    setBusy(kind);
    try {
      return await fn();
    } catch {
      toast.error("Something went wrong — please try again.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function suggest() {
    const r = await run("ai", () => proposeMeta(audit.id));
    if (!r) return;
    if (r.error) toast.error(r.error);
    else if (r.proposal) setProposal(r.proposal);
  }

  async function apply() {
    if (!proposal) return;
    const r = await run("apply", () => applyMeta(audit.id, proposal.title, proposal.excerpt));
    if (!r) return;
    if (r.error) return void toast.error(r.error);
    toast.success("Title & description updated");
    setProposal(null);
    startTransition(() => router.refresh());
  }

  async function related() {
    const r = await run("related", () => addRelatedLinks(audit.id));
    if (!r) return;
    if (r.error) return void toast.error(r.error);
    toast.success(`Added ${r.added?.length ?? 0} related links`);
    startTransition(() => router.refresh());
  }

  async function checkLinks() {
    const r = await run("links", () => checkOutboundLinks(audit.id));
    if (!r) return;
    if (r.error) return void toast.error(r.error);
    setLinks({ results: r.results ?? [], total: r.total ?? 0 });
    const broken = r.results?.filter((x) => x.status === "broken").length ?? 0;
    if (!r.results?.length) toast.success("No external links to check");
    else if (broken) toast.error(`${broken} broken link${broken === 1 ? "" : "s"} found`);
    else toast.success("No broken links found");
  }

  return (
    <li className="rounded-xl border border-line bg-ink-2">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId} className="flex w-full items-center gap-4 p-4 text-left">
        <ScoreRing score={audit.score} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{audit.title}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] capitalize ${STATUS[audit.status]}`}>{audit.status}</span>
          </span>
          <span className="mt-0.5 block truncate font-mono text-xs text-dim">/blog/{audit.slug}</span>
          <span className="mt-1 block text-xs text-dim">{audit.issues.length ? counts(audit.issues) : "No issues found"}</span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-dim transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div id={panelId} className="border-t border-line p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-dim">
            <span>{audit.stats.words.toLocaleString("en-US")} words</span>
            <span>{audit.stats.headings} sections</span>
            <span>title {audit.stats.titleLen} ch</span>
            <span>description {audit.stats.excerptLen} ch</span>
            <span>{audit.stats.internalLinks} internal · {audit.stats.externalLinks} external links</span>
            {audit.stats.keyword && <span>keyword “{audit.stats.keyword}”</span>}
          </div>

          {audit.issues.length ? (
            <ul className="space-y-2">
              {audit.issues.map((i) => {
                const s = SEV[i.severity];
                return (
                  <li key={i.id} className="flex gap-3 rounded-lg border border-line bg-ink/50 p-3 text-sm">
                    <s.icon className={`mt-0.5 size-4 shrink-0 ${s.cls}`} aria-label={s.label} />
                    <div className="min-w-0">
                      <p className="font-medium">
                        {i.label} <span className="font-normal text-dim">— {i.detail}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-dim">
                        <span className="text-paper/70">Fix:</span> {i.fix}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="flex items-center gap-2 rounded-lg border border-volt/30 bg-volt/5 p-3 text-sm text-volt">
              <CircleCheck className="size-4" /> This post passes every check.
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={suggest} disabled={busy !== null || !hasAi} title={hasAi ? undefined : "Add a Gemini key in Settings → AI"} className={`${btn} border-iris/40 text-iris hover:border-iris`}>
              {busy === "ai" ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              Fix title & description with AI
            </button>
            <button type="button" onClick={related} disabled={busy !== null} className={`${btn} ${hasRelated ? "border-volt/40 text-volt hover:border-volt" : ""}`}>
              {busy === "related" ? <LoaderCircle className="size-4 animate-spin" /> : <Link2 className="size-4" />}
              Add related links
            </button>
            <button type="button" onClick={checkLinks} disabled={busy !== null} className={btn}>
              {busy === "links" ? <LoaderCircle className="size-4 animate-spin" /> : <Unlink className="size-4" />}
              {busy === "links" ? "Checking links…" : "Check outbound links"}
            </button>
            <Link href={`/admin/posts/${audit.id}`} className={btn}>
              <PenLine className="size-4" /> Edit post
            </Link>
            {audit.status === "published" && (
              <Link href={`/blog/${audit.slug}`} target="_blank" className={`${btn} text-dim`}>
                <ExternalLink className="size-4" /> View
              </Link>
            )}
          </div>

          {proposal && <Proposal proposal={proposal} onChange={setProposal} onApply={apply} onCancel={() => setProposal(null)} applying={busy === "apply"} />}
          {links && <LinkResults {...links} onClose={() => setLinks(null)} />}
        </div>
      )}
    </li>
  );
}

function Counter({ n, min, max }: { n: number; min: number; max: number }) {
  const ok = n >= min && n <= max;
  return <span className={`font-mono text-[11px] ${ok ? "text-volt" : "text-amber-300"}`}>{n} ch</span>;
}

function Proposal({
  proposal,
  onChange,
  onApply,
  onCancel,
  applying,
}: {
  proposal: MetaProposal;
  onChange: (p: MetaProposal) => void;
  onApply: () => void;
  onCancel: () => void;
  applying: boolean;
}) {
  return (
    <section aria-label="AI suggestion" className="mt-4 rounded-xl border border-iris/30 bg-iris/[0.05] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-medium text-iris">
          <Sparkles className="size-4" /> AI suggestion — review before applying
        </p>
        <button type="button" onClick={onCancel} aria-label="Discard suggestion" className="grid size-8 place-items-center rounded-lg text-dim hover:text-paper">
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 text-sm">
          <p className="text-xs font-medium tracking-wide text-dim uppercase">Current</p>
          <div>
            <p className="text-xs text-dim">Title · {proposal.oldTitle.length} ch</p>
            <p className="mt-1 text-paper/80 line-through decoration-dim/60">{proposal.oldTitle}</p>
          </div>
          <div>
            <p className="text-xs text-dim">Meta description · {proposal.oldExcerpt.length} ch</p>
            <p className="mt-1 text-paper/80 line-through decoration-dim/60">{proposal.oldExcerpt || "(empty)"}</p>
          </div>
        </div>
        <div className="space-y-3">
          <p className="text-xs font-medium tracking-wide text-iris uppercase">Suggested (you can edit)</p>
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-xs text-dim">
              Title <Counter n={proposal.title.length} min={1} max={60} />
            </span>
            <input value={proposal.title} maxLength={120} onChange={(e) => onChange({ ...proposal, title: e.target.value })} className={inputCls} />
          </label>
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-xs text-dim">
              Meta description <Counter n={proposal.excerpt.length} min={140} max={158} />
            </span>
            <textarea
              rows={3}
              value={proposal.excerpt}
              maxLength={300}
              onChange={(e) => onChange({ ...proposal, excerpt: e.target.value })}
              className={`${inputCls} resize-y`}
            />
          </label>
        </div>
      </div>

      {proposal.notes.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-amber-300">
          {proposal.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-dim">The URL slug stays the same, so existing links keep working.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onApply} disabled={applying} className="inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-60">
          {applying && <LoaderCircle className="size-4 animate-spin" />} Apply
        </button>
        <button type="button" onClick={onCancel} className="h-9 rounded-lg px-3 text-sm text-dim hover:text-paper">
          Discard
        </button>
      </div>
    </section>
  );
}

const LINK_STYLE: Record<LinkCheck["status"], { icon: typeof Info; cls: string; label: string }> = {
  ok: { icon: CircleCheck, cls: "text-volt", label: "Works" },
  broken: { icon: CircleAlert, cls: "text-red-300", label: "Broken" },
  unverified: { icon: ShieldQuestion, cls: "text-amber-300", label: "Couldn't verify" },
};

function LinkResults({ results, total, onClose }: { results: LinkCheck[]; total: number; onClose: () => void }) {
  const order = { broken: 0, unverified: 1, ok: 2 } as const;
  const sorted = [...results].sort((a, b) => order[a.status] - order[b.status]);
  const n = (s: LinkCheck["status"]) => results.filter((r) => r.status === s).length;
  return (
    <section aria-label="Outbound link check" className="mt-4 rounded-xl border border-line bg-ink/50 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">
          Outbound links{" "}
          <span className="font-normal text-dim">
            — {n("ok")} working · {n("broken")} broken · {n("unverified")} couldn’t verify
            {total > results.length && ` · checked the first ${results.length} of ${total}`}
          </span>
        </p>
        <button type="button" onClick={onClose} aria-label="Close link results" className="grid size-8 place-items-center rounded-lg text-dim hover:text-paper">
          <X className="size-4" />
        </button>
      </div>
      {results.length === 0 ? (
        <p className="mt-2 text-sm text-dim">This post has no external https:// links.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {sorted.map((r) => {
            const s = LINK_STYLE[r.status];
            return (
              <li key={r.url} className="flex items-start gap-2.5 text-sm">
                <s.icon className={`mt-0.5 size-4 shrink-0 ${s.cls}`} aria-hidden />
                <div className="min-w-0">
                  <a href={r.url} target="_blank" rel="noreferrer noopener" className="block truncate text-paper/90 hover:text-volt">
                    {r.url}
                  </a>
                  <p className={`text-xs ${r.status === "ok" ? "text-dim" : s.cls}`}>
                    {s.label}
                    {r.note && ` — ${r.note}`}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-dim">Nothing in the post was changed. Fix broken links in the editor.</p>
    </section>
  );
}
