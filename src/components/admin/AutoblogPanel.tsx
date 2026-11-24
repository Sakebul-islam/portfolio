"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  CalendarClock,
  Check,
  ChevronDown,
  CircleAlert,
  ExternalLink,
  FileText,
  ImagePlus,
  LoaderCircle,
  Newspaper,
  PenLine,
  Play,
  Plus,
  Radio,
  Rss,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  addCover,
  cancelRun,
  disconnectLinkedin,
  previewLinkedinPost,
  shareLatestOnLinkedin,
  removeCover,
  saveAutoblog,
  setAutoblogEnabled,
  startRun,
  stepRun,
  testSource,
  type RunView,
} from "@/app/admin/autoblog-actions";
import type { AiImageStatus, AutoblogConfig, Cover, Feed } from "@/lib/autoblog/config";
import type { LinkedinStatus } from "@/lib/linkedin";
import { ImageField, inputCls } from "./fields";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STAGES = [
  { id: "research", label: "Research", icon: Search },
  { id: "write", label: "Write", icon: PenLine },
  { id: "cover", label: "Cover", icon: ImagePlus },
  { id: "ready", label: "Publish", icon: Send },
] as const;
const STAGE_STYLE: Record<string, string> = {
  published: "border-volt/40 bg-volt/10 text-volt",
  draft: "border-iris/40 bg-iris/10 text-iris",
  failed: "border-red-400/40 bg-red-400/10 text-red-300",
  skipped: "border-line text-dim",
};

type Props = {
  config: AutoblogConfig;
  covers: Cover[];
  /** Result of the last "Generate with Gemini" attempt (null = never tried). */
  aiImage: AiImageStatus | null;
  linkedin: LinkedinStatus;
  timezones: string[];
  heartbeat: string | null;
  today: { date: string; human: number; automated: number } | null;
  /** inProgress = today's run is going now; startsNow = it starts on the next check; retry = new try after today's failed run. */
  next: { research: string; publish: string; inProgress?: boolean; startsNow?: boolean; retry?: boolean } | null;
  checks: { gemini: boolean; gmail: boolean; cloudinary: boolean };
  runs: RunView[];
  posts: Record<string, { id: string; title: string; slug: string; published: boolean }>;
  /** Which page of the run history is shown (5 runs per page, newest first). */
  runPage: { page: number; pages: number; total: number; perPage: number };
};

const card = "rounded-2xl border border-line bg-ink-2 p-5 sm:p-6";
const h2 = "flex items-center gap-2 text-base font-medium";

export default function AutoblogPanel({ config, covers, aiImage, linkedin, timezones, heartbeat, today, next, checks, runs, posts, runPage }: Props) {
  const router = useRouter();
  const [cfg, setCfg] = useState(config);
  const [saving, startSaving] = useTransition();
  const dirty = JSON.stringify(cfg) !== JSON.stringify(config);
  const set = <K extends keyof AutoblogConfig>(k: K, v: AutoblogConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));

  // Relative times need the client clock (avoid hydration mismatches).
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setNow(Date.now()), 0);
    const i = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, []);

  const fmt = (iso: string, withDate = true) =>
    new Date(iso).toLocaleString("en-GB", {
      timeZone: config.timezone,
      ...(withDate ? { weekday: "short", day: "numeric", month: "short" } : {}),
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  const ago = (iso: string) => {
    if (!now) return "";
    const m = Math.round((now - Date.parse(iso)) / 60_000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  };
  const alive = heartbeat && now ? now - Date.parse(heartbeat) < 15 * 60_000 : false;

  function save() {
    startSaving(async () => {
      const r = await saveAutoblog(cfg);
      if (r.error) toast.error(r.error);
      else {
        toast.success("Auto-blog settings saved");
        router.refresh();
      }
    });
  }

  function toggle(on: boolean) {
    set("enabled", on);
    startSaving(async () => {
      const r = await setAutoblogEnabled(on);
      if (r.error) toast.error(r.error);
      else {
        toast.success(on ? "Auto-blog is ON" : "Auto-blog is OFF");
        router.refresh();
      }
    });
  }

  return (
    <div className="grid gap-6 pb-24 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-6">
        {/* ───────── Status ───────── */}
        <section className={`${card} relative overflow-hidden`}>
          <div aria-hidden className={`absolute -top-24 -right-24 size-64 rounded-full blur-3xl transition ${cfg.enabled ? "bg-volt/15" : "bg-transparent"}`} />
          <div className="relative flex flex-wrap items-start justify-between gap-5">
            <div>
              <p className="label">Daily auto-blog</p>
              <p className="mt-2 text-2xl font-medium tracking-tight">{config.enabled ? "Running on schedule" : "Turned off"}</p>
              {config.enabled && next ? (
                <p className="mt-2 text-sm text-dim">
                  {next.inProgress ? (
                    <>
                      Today&apos;s post is being made now → publish{" "}
                      <span className="text-paper">{Date.parse(next.publish) > (now ?? 0) ? fmt(next.publish, false) : "as soon as it's ready"}</span>
                    </>
                  ) : next.startsNow ? (
                    <>
                      {next.retry ? "New try for today" : "Today's run"} starts within <span className="text-paper">2 minutes</span> → publish{" "}
                      <span className="text-paper">{Date.parse(next.publish) > (now ?? 0) ? fmt(next.publish, false) : "as soon as it's ready"}</span>
                    </>
                  ) : (
                    <>
                      {next.retry ? "New try for today: research" : "Next: research"} <span className="text-paper">{fmt(next.research)}</span> → publish{" "}
                      <span className="text-paper">{fmt(next.publish, false)}</span>
                    </>
                  )}{" "}
                  <span className="text-dim/70">({config.timezone})</span>
                </p>
              ) : (
                <p className="mt-2 text-sm text-dim">Turn it on to post automatically every {config.days.length === 7 ? "day" : "posting day"}.</p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cfg.enabled}
              disabled={saving}
              onClick={() => toggle(!cfg.enabled)}
              className={`relative h-9 w-16 shrink-0 rounded-full border transition ${cfg.enabled ? "border-volt bg-volt" : "border-line bg-ink-3"}`}
            >
              <span className={`absolute top-1 left-1 size-[26px] rounded-full transition-transform ${cfg.enabled ? "translate-x-7 bg-ink" : "bg-paper"}`} />
              <span className="sr-only">Auto-blog on/off</span>
            </button>
          </div>

          <div className="relative mt-6 grid gap-3 text-sm sm:grid-cols-4">
            <Check2 ok={alive} label="Scheduler" detail={heartbeat ? `checked ${ago(heartbeat)}` : "no check-in yet"} />
            <Check2 ok={checks.gemini} label="Gemini key" detail={checks.gemini ? "connected" : "add in Settings → AI"} />
            <Check2 ok={checks.cloudinary} label="Cloudinary" detail={checks.cloudinary ? "covers ready" : "add in Settings → Media"} />
            <Check2 ok={checks.gmail} label="Gmail" detail={checks.gmail ? "emails on" : "optional"} soft />
          </div>
          {today && (
            <div className="relative mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-ink/50 px-3 py-2.5 text-xs text-dim">
              <span className="font-medium text-paper">Today</span>
              <span>
                Your posts: <span className="font-mono text-paper">{today.human}</span>
              </span>
              <span>
                Automated: <span className={`font-mono ${today.automated ? "text-volt" : "text-paper"}`}>{today.automated}/1</span>
              </span>
              <span className="basis-full text-[11px] text-dim/80 sm:basis-auto sm:ml-auto">
                One automated post per day · posts you write yourself never block it
              </span>
            </div>
          )}
          {!alive && (
            <p className="relative mt-4 flex gap-2 rounded-lg border border-line bg-ink/60 p-3 text-xs leading-relaxed text-dim">
              <Radio className="mt-0.5 size-3.5 shrink-0 text-volt" />
              The clock runs on the live site (a Netlify scheduled function that checks every 2 minutes). It starts after you deploy; on your
              computer, use “Run now” to test.
            </p>
          )}
        </section>

        {/* ───────── Schedule ───────── */}
        <section className={card}>
          <h2 className={h2}>
            <CalendarClock className="size-4 text-volt" /> Schedule
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <LabeledInput label="Start research at" hint="AM/PM per your clock">
              <input type="time" step={300} value={cfg.researchTime} onChange={(e) => set("researchTime", e.target.value)} className={inputCls} />
            </LabeledInput>
            <LabeledInput label="Publish at" hint="≥ 5 min after research">
              <input type="time" step={300} value={cfg.publishTime} onChange={(e) => set("publishTime", e.target.value)} className={inputCls} />
            </LabeledInput>
            <LabeledInput label="Time zone">
              <select value={cfg.timezone} onChange={(e) => set("timezone", e.target.value)} className={inputCls}>
                {timezones.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </LabeledInput>
          </div>

          <p className="mt-5 text-xs font-medium tracking-wide text-paper/80">Posting days</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {DAYS.map((d, i) => {
              const on = cfg.days.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set("days", on ? cfg.days.filter((x) => x !== i) : [...cfg.days, i].sort())}
                  className={`h-9 w-12 rounded-lg border text-sm transition ${on ? "border-volt bg-volt/10 text-volt" : "border-line text-dim hover:text-paper"}`}
                >
                  {d}
                </button>
              );
            })}
            <button type="button" onClick={() => set("days", [0, 1, 2, 3, 4, 5, 6])} className="h-9 rounded-lg px-3 text-xs text-dim hover:text-paper">
              Every day
            </button>
          </div>

          <p className="mt-5 text-xs font-medium tracking-wide text-paper/80">When the post is ready</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(
              [
                ["publish", "Publish automatically", "Goes live at the publish time."],
                ["draft", "Save as draft for review", "You check it, then click Publish."],
              ] as const
            ).map(([id, title, desc]) => (
              <button
                key={id}
                type="button"
                onClick={() => set("mode", id)}
                className={`rounded-xl border p-3.5 text-left transition ${cfg.mode === id ? "border-volt/60 bg-volt/[0.06]" : "border-line hover:border-paper/25"}`}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span className={`grid size-4 place-items-center rounded-full border ${cfg.mode === id ? "border-volt bg-volt" : "border-line"}`}>
                    {cfg.mode === id && <Check className="size-3 text-ink" />}
                  </span>
                  {title}
                </span>
                <span className="mt-1 block pl-6 text-xs text-dim">{desc}</span>
              </button>
            ))}
          </div>

          <label className="mt-5 flex cursor-pointer items-center gap-3 text-sm select-none">
            <input type="checkbox" checked={cfg.notifyEmail} onChange={(e) => set("notifyEmail", e.target.checked)} className="peer sr-only" />
            <span className="relative h-6 w-11 rounded-full border border-line bg-ink-3 transition peer-checked:border-volt peer-checked:bg-volt after:absolute after:top-0.5 after:left-0.5 after:size-[18px] after:rounded-full after:bg-paper after:transition peer-checked:after:translate-x-5 peer-checked:after:bg-ink" />
            Email me when a post is published, ready for review, or fails
          </label>
        </section>

        <LinkedinCard status={linkedin} on={cfg.shareLinkedIn} setOn={(v) => set("shareLinkedIn", v)} />

        {/* ───────── Content ───────── */}
        <section className={card}>
          <h2 className={h2}>
            <FileText className="size-4 text-volt" /> What to write about
          </h2>
          <div className="mt-5 space-y-4">
            <LabeledInput label="Focus" hint="Gemini only picks stories that match this.">
              <textarea rows={3} value={cfg.focus} onChange={(e) => set("focus", e.target.value)} className={`${inputCls} [field-sizing:content]`} />
            </LabeledInput>
            <LabeledInput label="Avoid">
              <textarea rows={2} value={cfg.avoid} onChange={(e) => set("avoid", e.target.value)} className={`${inputCls} [field-sizing:content]`} />
            </LabeledInput>
            <div className="grid gap-4 sm:grid-cols-3">
              <LabeledInput label="Tone">
                <select value={cfg.tone} onChange={(e) => set("tone", e.target.value as AutoblogConfig["tone"])} className={inputCls}>
                  <option value="friendly">Friendly</option>
                  <option value="professional">Professional</option>
                  <option value="technical">Technical</option>
                </select>
              </LabeledInput>
              <LabeledInput label="Length">
                <select value={cfg.length} onChange={(e) => set("length", e.target.value as AutoblogConfig["length"])} className={inputCls}>
                  <option value="short">Short (≈ 650 words)</option>
                  <option value="medium">Medium (≈ 1,000 words)</option>
                  <option value="long">Long (≈ 1,500 words)</option>
                </select>
              </LabeledInput>
              <LabeledInput label="News freshness">
                <select value={cfg.freshHours} onChange={(e) => set("freshHours", Number(e.target.value))} className={inputCls}>
                  <option value={24}>Last 24 hours</option>
                  <option value={12}>Last 12 hours</option>
                </select>
              </LabeledInput>
            </div>
          </div>
        </section>

        {/* ───────── Sources ───────── */}
        <Sources feeds={cfg.feeds} onChange={(f) => set("feeds", f)} />

        {/* ───────── Covers ───────── */}
        <Covers covers={covers} aiImage={aiImage} mode={cfg.coverMode} saved={config.coverMode} onMode={(m) => set("coverMode", m)} />
      </div>

      {/* ───────── Right column: run now + history ───────── */}
      <div className="min-w-0 space-y-6 xl:sticky xl:top-6 xl:self-start">
        <RunNow onDone={() => router.refresh()} />
        <History runs={runs} posts={posts} fmt={fmt} runPage={runPage} />
      </div>

      {/* Save bar */}
      <div
        className={`fixed inset-x-0 bottom-4 z-40 mx-auto flex w-fit items-center gap-3 rounded-xl border border-line bg-ink-2/95 py-2 pr-2 pl-4 shadow-2xl backdrop-blur transition md:left-60 ${
          dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
        }`}
      >
        <span className="text-sm text-dim">Unsaved changes</span>
        <button type="button" onClick={() => setCfg(config)} className="h-9 rounded-lg px-3 text-sm text-dim hover:text-paper">
          Discard
        </button>
        <button type="button" onClick={save} disabled={saving} className="inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-70">
          {saving && <LoaderCircle className="size-4 animate-spin" />} Save settings
        </button>
      </div>
    </div>
  );
}

/* ───────── small pieces ───────── */

function LabeledInput({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-2 text-xs font-medium tracking-wide text-paper/80">
        {label} {hint && <span className="font-normal text-dim">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function Check2({ ok, label, detail, soft }: { ok: boolean; label: string; detail: string; soft?: boolean }) {
  return (
    <div className="rounded-lg border border-line bg-ink/50 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-xs text-dim">
        <span className={`size-1.5 rounded-full ${ok ? "bg-volt" : soft ? "bg-dim/50" : "bg-amber-400"}`} /> {label}
      </p>
      <p className="mt-0.5 truncate text-sm">{detail}</p>
    </div>
  );
}

const SOURCES_PER_PAGE = 12;
const OWN_GROUP = "Your sources";
const groupOf = (f: Feed) => f.group || OWN_GROUP;

/** Page buttons: 1 … 4 5 6 … 11 */
function pageList(cur: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, cur - 1, cur, cur + 1].filter((p) => p >= 1 && p <= total));
  const out: (number | "…")[] = [];
  [...set].sort((a, b) => a - b).forEach((p, i, arr) => {
    if (i && p - arr[i - 1] > 1) out.push("…");
    out.push(p);
  });
  return out;
}

function Sources({ feeds, onChange }: { feeds: Feed[]; onChange: (f: Feed[]) => void }) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [busy, start] = useTransition();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [page, setPage] = useState(1);
  const enabled = feeds.filter((f) => f.enabled).length;


  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of feeds) counts.set(groupOf(f), (counts.get(groupOf(f)) ?? 0) + 1);
    return [...counts.entries()];
  }, [feeds]);
  const shown = useMemo(() => {
    const s = query.trim().toLowerCase();
    return feeds.filter((f) => (group === "all" || groupOf(f) === group) && (!s || f.label.toLowerCase().includes(s) || f.url.toLowerCase().includes(s)));
  }, [feeds, query, group]);
  const pages = Math.max(1, Math.ceil(shown.length / SOURCES_PER_PAGE));
  const cur = Math.min(page, pages);
  const visible = shown.slice((cur - 1) * SOURCES_PER_PAGE, cur * SOURCES_PER_PAGE);
  const shownOn = shown.filter((f) => f.enabled).length;

  const update = (u: string, patch: Partial<Feed>) => onChange(feeds.map((f) => (f.url === u ? { ...f, ...patch } : f)));
  /** Turns every source in the current search / group on or off. */
  const setShown = (on: boolean) => {
    const inView = new Set(shown.map((f) => f.url));
    onChange(feeds.map((f) => (inView.has(f.url) ? { ...f, enabled: on } : f)));
  };

  function add() {
    const u = url.trim();
    if (!u) return;
    if (feeds.some((f) => f.url === u)) return toast.error("That source is already in the list.");
    start(async () => {
      const r = await testSource(u);
      if (r.error) return void toast.error(r.error);
      onChange([...feeds, { url: u, label: label.trim() || new URL(u).hostname.replace(/^www\./, ""), enabled: true, group: OWN_GROUP }]);
      setUrl("");
      setLabel("");
      setQuery("");
      setGroup(OWN_GROUP);
      setPage(Number.MAX_SAFE_INTEGER); // jump to the last page, where the new source is
      toast.success(`Added — ${r.count} articles found. Remember to save.`);
    });
  }

  function test(u: string) {
    start(async () => {
      const r = await testSource(u);
      if (r.error) toast.error(r.error);
      else toast.success(`${r.count} articles · latest ${r.latest ? new Date(r.latest.date).toLocaleDateString() : "—"}: ${r.latest?.title ?? ""}`.slice(0, 160));
    });
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={h2}>
          <Rss className="size-4 text-volt" /> News sources
        </h2>
        <span className="font-mono text-xs text-dim">
          {enabled}/{feeds.length} on
        </span>
      </div>
      <p className="mt-1 text-sm text-dim">
        RSS / Atom feeds read on every run — official blogs, browsers, tools, AI labs, newsletters and community. Each run shortlists the most relevant fresh
        stories, at most 3 per source, so a busy feed can&apos;t crowd out the rest.
      </p>

      {/* Search + group filter + bulk on/off for what's shown */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search sources</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-dim" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name or URL"
            className={`${inputCls} h-9 pl-8`}
          />
        </label>
        <label className="sr-only" htmlFor="source-group">
          Group
        </label>
        <select
          id="source-group"
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setPage(1);
          }}
          className={`${inputCls} h-9 w-auto py-0`}
        >
          <option value="all">All groups ({feeds.length})</option>
          {groups.map(([g, n]) => (
            <option key={g} value={g}>
              {g} ({n})
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setShown(true)} disabled={!shown.length || shownOn === shown.length} className="h-9 rounded-lg border border-line px-3 text-xs text-dim hover:text-paper disabled:opacity-40">
          All on
        </button>
        <button type="button" onClick={() => setShown(false)} disabled={!shownOn} className="h-9 rounded-lg border border-line px-3 text-xs text-dim hover:text-paper disabled:opacity-40">
          All off
        </button>
      </div>

      {visible.length ? (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line">
          {visible.map((f) => (
            <li key={f.url} className="flex items-center gap-3 bg-ink/40 px-3 py-2.5">
              <button
                type="button"
                role="switch"
                aria-checked={f.enabled}
                aria-label={`Use ${f.label}`}
                onClick={() => update(f.url, { enabled: !f.enabled })}
                className={`relative h-5 w-9 shrink-0 rounded-full border transition ${f.enabled ? "border-volt bg-volt" : "border-line bg-ink-3"}`}
              >
                <span className={`absolute top-0.5 left-0.5 size-3.5 rounded-full transition-transform ${f.enabled ? "translate-x-4 bg-ink" : "bg-paper"}`} />
              </button>
              <div className="min-w-0 flex-1">
                <input
                  value={f.label}
                  onChange={(e) => update(f.url, { label: e.target.value })}
                  className={`w-full bg-transparent text-sm outline-none ${f.enabled ? "" : "text-dim"}`}
                  aria-label="Source name"
                />
                <p className="truncate font-mono text-[11px] text-dim">
                  <span className="text-dim/80">{groupOf(f)}</span> · {f.url}
                </p>
              </div>
              <button type="button" onClick={() => test(f.url)} disabled={busy} className="rounded-md px-2 py-1 text-xs text-dim hover:bg-ink-3 hover:text-paper">
                Test
              </button>
              <button type="button" aria-label={`Remove ${f.label}`} onClick={() => onChange(feeds.filter((x) => x.url !== f.url))} className="rounded-md p-1.5 text-dim hover:bg-ink-3 hover:text-red-300">
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed border-line p-6 text-center text-sm text-dim">No sources match.</p>
      )}

      {/* Pagination */}
      {shown.length > 0 && (
        <nav aria-label="Sources pages" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-dim">
          <span>
            {(cur - 1) * SOURCES_PER_PAGE + 1}–{Math.min(cur * SOURCES_PER_PAGE, shown.length)} of {shown.length}
            {shown.length !== feeds.length && ` (filtered from ${feeds.length})`} · {shownOn} on
          </span>
          {pages > 1 && (
            <span className="flex items-center gap-1">
              <button type="button" onClick={() => setPage(cur - 1)} disabled={cur === 1} aria-label="Previous page" className="grid size-8 place-items-center rounded-md border border-line hover:text-paper disabled:opacity-40">
                <ChevronDown className="size-3.5 rotate-90" />
              </button>
              {pageList(cur, pages).map((p, i) =>
                p === "…" ? (
                  <span key={`gap-${i}`} className="px-1">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    aria-current={p === cur ? "page" : undefined}
                    className={`h-8 min-w-8 rounded-md border px-2 font-mono ${p === cur ? "border-volt/60 bg-volt/10 text-volt" : "border-line hover:text-paper"}`}
                  >
                    {p}
                  </button>
                ),
              )}
              <button type="button" onClick={() => setPage(cur + 1)} disabled={cur === pages} aria-label="Next page" className="grid size-8 place-items-center rounded-md border border-line hover:text-paper disabled:opacity-40">
                <ChevronDown className="size-3.5 -rotate-90" />
              </button>
            </span>
          )}
        </nav>
      )}

      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_180px_auto]">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/feed.xml" className={inputCls} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} />
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name (optional)" className={inputCls} />
        <button type="button" onClick={add} disabled={busy || !url.trim()} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-line px-4 text-sm hover:border-volt/50 hover:text-volt disabled:opacity-50">
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />} Add source
        </button>
      </div>
    </section>
  );
}

function Covers({
  covers,
  aiImage,
  mode,
  saved,
  onMode,
}: {
  covers: Cover[];
  aiImage: AiImageStatus | null;
  mode: AutoblogConfig["coverMode"];
  saved: AutoblogConfig["coverMode"];
  onMode: (m: AutoblogConfig["coverMode"]) => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [form, setForm] = useState<Cover>({ url: "", desc: "", credit: "", creditUrl: "" });
  const [adding, setAdding] = useState(false);
  const [key, setKey] = useState(0);

  function add() {
    start(async () => {
      const r = await addCover(form);
      if (r.error) return void toast.error(r.error);
      toast.success("Photo added to the library");
      setForm({ url: "", desc: "", credit: "", creditUrl: "" });
      setKey((k) => k + 1);
      setAdding(false);
      router.refresh();
    });
  }
  async function remove(url: string) {
    const ok = await confirmDialog({
      title: "Remove this photo from the cover library?",
      message: "Posts that already use it keep their own copy.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    start(async () => {
      const r = await removeCover(url);
      if (r.error) toast.error(r.error);
      else router.refresh();
    });
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={h2}>
          <ImagePlus className="size-4 text-volt" /> Post images
        </h2>
        <span className="font-mono text-xs text-dim">{covers.length} in library</span>
      </div>
      <p className="mt-1 text-sm text-dim">
        How each post gets its images. Every image is copied into your Cloudinary — posts never link to other sites&apos; images — and recently used photos are
        skipped.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {(
          [
            ["source", "Image from the source articles", "The official announcement's own image first (e.g. the company's launch banner); if it has none, the lead image of the news articles the post is based on — credited with a link to each. Falls back to a public photo, then the library."],
            ["web", "Public photo for each post", "An openly licensed photo found for the post (CC / public domain, via Openverse) as the cover, plus one inside the article — credited. Falls back to the library."],
            ["ai", "Generate with Gemini", "Needs billing on your Gemini key; falls back to a public photo, then the library."],
            ["library", "Photo library", "One of your photos below (works with the free Gemini key)."],
          ] as const
        ).map(([id, title, desc]) => (
          <button
            key={id}
            type="button"
            onClick={() => onMode(id)}
            className={`rounded-xl border p-3 text-left transition ${mode === id ? "border-volt/60 bg-volt/[0.06]" : "border-line hover:border-paper/25"}`}
          >
            <span className="flex items-center justify-between gap-2 text-sm font-medium">
              {title}
              {saved === id && <span className="rounded-full bg-volt/15 px-2 py-0.5 text-[10px] font-medium text-volt">In use</span>}
            </span>
            <span className="mt-0.5 block text-xs text-dim">{desc}</span>
            {id === "ai" && (
              <span className={`mt-2 block text-[11px] ${aiImage?.ok ? "text-emerald-300" : aiImage ? "text-amber-300" : "text-dim"}`}>
                {!aiImage
                  ? "Not tried yet."
                  : aiImage.ok
                    ? `Working — last image ${new Date(aiImage.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.`
                    : aiImage.billing
                      ? "Not available on your key: Google gives free-tier keys no image quota. Enable billing on the key in Google AI Studio — until then posts get a public photo."
                      : `Last try failed: ${aiImage.reason ?? "unknown error"} — posts got a public photo instead.`}
              </span>
            )}
          </button>
        ))}
      </div>
      {mode !== saved && <p className="mt-2 text-xs text-amber-300">Click “Save settings” at the bottom to use this option for the next posts.</p>}

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {covers.map((c) => (
          <figure key={c.url} className="group relative overflow-hidden rounded-xl border border-line bg-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.url.replace("/upload/", "/upload/c_fill,w_400,h_225,q_auto,f_auto/")} alt={c.desc} loading="lazy" className="aspect-video w-full object-cover" />
            <figcaption className="p-2.5">
              <p className="line-clamp-2 text-xs leading-snug">{c.desc}</p>
              {c.credit && <p className="mt-1 truncate text-[11px] text-dim">© {c.credit}</p>}
            </figcaption>
            <button
              type="button"
              onClick={() => remove(c.url)}
              disabled={busy}
              aria-label="Remove photo"
              className="absolute top-2 right-2 grid size-7 place-items-center rounded-md bg-ink/80 text-dim opacity-0 backdrop-blur transition group-hover:opacity-100 hover:text-red-300 focus:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          </figure>
        ))}
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="grid aspect-video place-items-center rounded-xl border border-dashed border-line text-sm text-dim transition hover:border-volt/50 hover:text-volt"
        >
          <span className="flex flex-col items-center gap-1">
            <Plus className="size-5" /> Add photo
          </span>
        </button>
      </div>

      {adding && (
        <div className="mt-4 space-y-3 rounded-xl border border-line bg-ink/50 p-4">
          <ImageField key={key} name="cover-upload" label="Photo (upload, or paste a URL below)" folder="blog" onChange={(u) => setForm((f) => ({ ...f, url: u }))} />
          <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://… image URL" className={inputCls} />
          <input value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} placeholder="What it shows, e.g. “developer typing on a laptop at night”" className={inputCls} />
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={form.credit} onChange={(e) => setForm({ ...form, credit: e.target.value })} placeholder="Photographer (for the credit line)" className={inputCls} />
            <input value={form.creditUrl} onChange={(e) => setForm({ ...form, creditUrl: e.target.value })} placeholder="Photo page URL (Unsplash/Pexels…)" className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="h-9 rounded-lg px-3 text-sm text-dim hover:text-paper">
              Cancel
            </button>
            <button type="button" onClick={add} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-60">
              {busy && <LoaderCircle className="size-4 animate-spin" />} Add to library
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function StageTrack({ stage }: { stage: string }) {
  const idx = STAGES.findIndex((s) => s.id === stage);
  const done = stage === "published" || stage === "draft";
  return (
    <ol className="grid grid-cols-4 gap-2">
      {STAGES.map((s, i) => {
        const state = done || i < idx ? "done" : i === idx && stage !== "failed" ? "active" : stage === "failed" && i === Math.max(idx, 0) ? "fail" : "todo";
        return (
          <li key={s.id} className="flex flex-col items-center gap-1.5 text-center">
            <span
              className={`grid size-9 place-items-center rounded-full border transition ${
                state === "done" ? "border-volt bg-volt text-ink" : state === "active" ? "border-volt text-volt" : state === "fail" ? "border-red-400 text-red-300" : "border-line text-dim"
              }`}
            >
              {state === "done" ? <Check className="size-4" /> : state === "active" ? <LoaderCircle className="size-4 animate-spin" /> : <s.icon className="size-4" />}
            </span>
            <span className={`text-[11px] ${state === "todo" ? "text-dim" : ""}`}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function RunNow({ onDone }: { onDone: () => void }) {
  const [run, setRun] = useState<RunView | null>(null);
  const [running, setRunning] = useState(false);

  async function go(mode: "publish" | "draft") {
    if (
      mode === "publish" &&
      !(await confirmDialog({
        title: "Publish a new post right now?",
        message: "The auto-blog will research today's news, write a post and publish it on your blog immediately.",
        confirmLabel: "Research & publish",
        tone: "primary",
        icon: "send",
      }))
    )
      return;
    setRunning(true);
    try {
      const r = await startRun(mode);
      if (r.error || !r.run) throw new Error(r.error || "Couldn't start.");
      setRun(r.run);
      let cur = r.run;
      // One stage per call; a failed stage is retried automatically (max 3 attempts, then "failed").
      // If Gemini is busy, the run waits and retries by itself in the background — stop here and say when.
      for (let i = 0; i < 24; i++) {
        const s = await stepRun(cur.id);
        if (s.error) throw new Error(s.error);
        if (s.run) setRun((cur = s.run));
        if (s.waitingUntil) {
          const at = new Date(s.waitingUntil).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
          toast(`Gemini is busy right now. The run will retry by itself at ${at} — you'll get an email when the post is done.`, { icon: "⏳", duration: 8000 });
          break;
        }
        if (!["research", "write", "cover", "ready"].includes(cur.stage)) break;
      }
      if (cur.stage === "published") toast.success("Published! 🎉");
      else if (cur.stage === "draft") toast.success("Draft ready in Blog posts");
      else if (cur.stage === "failed") toast.error(cur.error || "The run failed — see the log.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setRunning(false);
      onDone();
    }
  }

  return (
    <section className={card}>
      <h2 className={h2}>
        <Play className="size-4 text-volt" /> Run now
      </h2>
      <p className="mt-1 text-sm text-dim">Do today’s research and writing immediately — great for testing.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" disabled={running} onClick={() => go("publish")} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-volt text-sm font-medium text-ink disabled:opacity-60">
          {running ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />} Publish now
        </button>
        <button type="button" disabled={running} onClick={() => go("draft")} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line text-sm hover:border-paper/30 disabled:opacity-60">
          <PenLine className="size-4" /> Make a draft
        </button>
      </div>
      {run && (
        <div className="mt-5 space-y-4">
          <StageTrack stage={run.stage} />
          {run.topic && <p className="text-sm">“{run.topic}”</p>}
          <pre className="max-h-48 overflow-auto rounded-lg border border-line bg-ink p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-dim">{run.log || "Starting…"}</pre>
          {run.postId && (run.stage === "published" || run.stage === "draft") && (
            <Link href={`/admin/posts/${run.postId}`} className="inline-flex items-center gap-1.5 text-sm text-volt hover:underline">
              Open the post <ExternalLink className="size-3.5" />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function History({
  runs,
  posts,
  fmt,
  runPage,
}: {
  runs: RunView[];
  posts: Props["posts"];
  fmt: (iso: string, withDate?: boolean) => string;
  runPage: Props["runPage"];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [, start] = useTransition();
  const list = useMemo(() => runs, [runs]);

  return (
    <section className={card}>
      <h2 className={h2}>
        <Newspaper className="size-4 text-volt" /> Run history
        {runPage.total > 0 && <span className="ml-auto text-xs font-normal text-dim">{runPage.total} runs</span>}
      </h2>
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-dim">No runs yet.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {list.map((r) => {
            const post = r.postId ? posts[r.postId] : undefined;
            const active = ["research", "write", "cover", "ready"].includes(r.stage);
            return (
              <li key={r.id} className="rounded-xl border border-line bg-ink/40">
                <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-start gap-3 p-3 text-left">
                  <span className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] uppercase ${STAGE_STYLE[r.stage] ?? "border-volt/40 text-volt"}`}>
                    {r.stage}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm">{post?.title || r.topic || "Researching…"}</span>
                    <span className="mt-0.5 block text-[11px] text-dim">
                      {fmt(r.createdAt)} · {r.trigger === "cron" ? "scheduled" : "manual"}
                    </span>
                  </span>
                  <ChevronDown className={`mt-1 size-3.5 shrink-0 text-dim transition ${open === r.id ? "rotate-180" : ""}`} />
                </button>
                {open === r.id && (
                  <div className="space-y-3 border-t border-line p-3">
                    {r.error && (
                      // Still active = waiting to retry (amber); finished with an error = failed (red).
                      <p className={`flex gap-1.5 text-xs ${active ? "text-amber-200" : "text-red-300"}`}>
                        <CircleAlert className="mt-px size-3.5 shrink-0" /> {r.error}
                      </p>
                    )}
                    <pre className="max-h-56 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-dim">{r.log || "—"}</pre>
                    <div className="flex flex-wrap gap-3 text-xs">
                      {post && (
                        <Link href={`/admin/posts/${post.id}`} className="text-volt hover:underline">
                          Edit post
                        </Link>
                      )}
                      {post?.published && (
                        <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer" className="text-volt hover:underline">
                          View live
                        </a>
                      )}
                      {active && (
                        <button
                          type="button"
                          onClick={() =>
                            start(async () => {
                              await cancelRun(r.id);
                              router.refresh();
                            })
                          }
                          className="text-dim hover:text-red-300"
                        >
                          Cancel run
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {runPage.pages > 1 && <RunPager {...runPage} />}
    </section>
  );
}

/** Page links for the run history: ‹ 1 2 3 … › (the URL keeps the page, e.g. ?runs=2). */
function RunPager({ page, pages, total, perPage }: Props["runPage"]) {
  const href = (n: number) => (n <= 1 ? "/admin/autoblog" : `/admin/autoblog?runs=${n}`);
  // First, last, and the pages next to the current one; gaps become "…".
  const shown = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const first = (page - 1) * perPage + 1;
  const last = Math.min(page * perPage, total);
  const btn = "grid h-8 min-w-8 place-items-center rounded-lg border px-2 text-xs transition";
  return (
    <nav aria-label="Run history pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
      <span className="text-xs text-dim">
        {first}–{last} of {total}
      </span>
      <div className="flex items-center gap-1">
        {page > 1 ? (
          <Link href={href(page - 1)} scroll={false} aria-label="Newer runs" className={`${btn} border-line hover:border-paper/30`}>
            ‹
          </Link>
        ) : (
          <span className={`${btn} border-line opacity-40`}>‹</span>
        )}
        {shown.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i > 0 && n - shown[i - 1] > 1 && <span className="px-1 text-xs text-dim">…</span>}
            <Link
              href={href(n)}
              scroll={false}
              aria-current={n === page ? "page" : undefined}
              className={`${btn} ${n === page ? "border-volt bg-volt font-semibold text-ink" : "border-line hover:border-paper/30"}`}
            >
              {n}
            </Link>
          </span>
        ))}
        {page < pages ? (
          <Link href={href(page + 1)} scroll={false} aria-label="Older runs" className={`${btn} border-line hover:border-paper/30`}>
            ›
          </Link>
        ) : (
          <span className={`${btn} border-line opacity-40`}>›</span>
        )}
      </div>
    </nav>
  );
}

/* ───────── LinkedIn ───────── */

function LinkedinCard({ status, on, setOn }: { status: LinkedinStatus; on: boolean; setOn: (v: boolean) => void }) {
  const router = useRouter();
  const [busy, startBusy] = useTransition();
  const [preview, setPreview] = useState<{ title: string; text: string } | null>(null);
  const live = status.connected && !status.expired;
  const daysLeft = status.daysLeft ?? 0;

  // Coming back from LinkedIn's sign-in page.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("linkedin") === "connected") toast.success("LinkedIn connected.");
    const err = q.get("linkedin_error");
    if (err) toast.error(err, { duration: 8000 });
    if (q.has("linkedin") || err) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const doPreview = () =>
    startBusy(async () => {
      const r = await previewLinkedinPost().catch(() => ({ error: "The server took too long — please try again.", preview: undefined, title: undefined }));
      if (r.error) toast.error(r.error);
      else setPreview({ title: r.title ?? "", text: r.preview ?? "" });
    });
  const doShare = () =>
    startBusy(async () => {
      const ok = await confirmDialog({
        title: "Share the latest post on LinkedIn now?",
        message: "It is posted publicly on your LinkedIn profile right away, written in the same style as the preview.",
        confirmLabel: "Share now",
      });
      if (!ok) return;
      const r = await shareLatestOnLinkedin().catch(() => ({ error: "The server took too long — check your LinkedIn profile before trying again." }));
      if (r.error) toast.error(r.error, { duration: 8000 });
      else toast.success("Shared on LinkedIn.");
    });
  const doDisconnect = () =>
    startBusy(async () => {
      const ok = await confirmDialog({ title: "Disconnect LinkedIn?", message: "New posts stop being shared until you connect again.", confirmLabel: "Disconnect" });
      if (!ok) return;
      await disconnectLinkedin().catch(() => toast.error("Couldn't disconnect — please try again."));
      router.refresh();
    });

  return (
    <section className={card}>
      <h2 className={h2}>
        <Send className="size-4 text-volt" /> Share on LinkedIn
      </h2>
      <p className="mt-2 text-sm text-dim">
        When a post is published here, it is also posted on your LinkedIn profile with a short write-up in your own voice, a link card to the post, and your hashtags.
      </p>

      {!status.configured ? (
        <div className="mt-4 space-y-2 rounded-xl border border-line p-4 text-sm">
          <p>
            First add your LinkedIn app&apos;s Client ID and Client Secret in{" "}
            <Link href="/admin/settings#linkedin" className="text-volt underline underline-offset-4">
              Settings → LinkedIn
            </Link>
            .
          </p>
          <p className="text-dim">
            In the app&apos;s <b>Auth</b> tab, add this redirect URL: <code className="break-all text-paper">{status.redirectUri}</code>
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          {live ? (
            <span className="flex items-center gap-2">
              <Check className="size-4 text-volt" /> Connected{status.name ? ` as ${status.name}` : ""} · {daysLeft} day{daysLeft === 1 ? "" : "s"} until you need to reconnect
            </span>
          ) : (
            <span className="flex items-center gap-2 text-amber-300">
              <CircleAlert className="size-4" /> {status.connected ? "The connection expired (LinkedIn allows 60 days)." : "Not connected yet."}
            </span>
          )}
          <a href="/admin/linkedin/connect" className="rounded-full border border-line px-4 py-1.5 hover:border-paper/30">
            {status.connected ? "Reconnect LinkedIn" : "Connect LinkedIn"}
          </a>
          {status.connected && (
            <button type="button" onClick={doDisconnect} disabled={busy} className="text-dim underline underline-offset-4 hover:text-paper">
              Disconnect
            </button>
          )}
        </div>
      )}

      <label className={`mt-5 flex items-center gap-3 text-sm select-none ${live ? "cursor-pointer" : "opacity-50"}`}>
        <input type="checkbox" checked={on && live} disabled={!live} onChange={(e) => setOn(e.target.checked)} className="peer sr-only" />
        <span className="relative h-6 w-11 rounded-full border border-line bg-ink-3 transition peer-checked:border-volt peer-checked:bg-volt after:absolute after:top-0.5 after:left-0.5 after:size-[18px] after:rounded-full after:bg-paper after:transition peer-checked:after:translate-x-5 peer-checked:after:bg-ink" />
        Share every new auto-blog post on LinkedIn when it goes live
      </label>

      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" onClick={doPreview} disabled={busy} className="flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm hover:border-paper/30 disabled:opacity-50">
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <FileText className="size-4" />} Preview the LinkedIn text
        </button>
        <button type="button" onClick={doShare} disabled={busy || !live} className="flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm hover:border-paper/30 disabled:opacity-50">
          <Send className="size-4" /> Share latest post now
        </button>
      </div>
      {preview && (
        <div className="mt-4 rounded-xl border border-line bg-ink-3 p-4">
          <p className="label mb-2">Preview · {preview.title} · nothing was posted</p>
          <pre className="font-sans text-sm whitespace-pre-wrap text-paper">{preview.text}</pre>
        </div>
      )}
    </section>
  );
}
