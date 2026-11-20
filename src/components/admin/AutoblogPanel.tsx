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
  removeCover,
  saveAutoblog,
  setAutoblogEnabled,
  startRun,
  stepRun,
  testSource,
  type RunView,
} from "@/app/admin/autoblog-actions";
import type { AutoblogConfig, Cover, Feed } from "@/lib/autoblog/config";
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
  timezones: string[];
  heartbeat: string | null;
  today: { date: string; human: number; automated: number } | null;
  /** inProgress = today's run is going now; startsNow = it starts on the next check; retry = new try after today's failed run. */
  next: { research: string; publish: string; inProgress?: boolean; startsNow?: boolean; retry?: boolean } | null;
  checks: { gemini: boolean; gmail: boolean; cloudinary: boolean };
  runs: RunView[];
  posts: Record<string, { id: string; title: string; slug: string; published: boolean }>;
};

const card = "rounded-2xl border border-line bg-ink-2 p-5 sm:p-6";
const h2 = "flex items-center gap-2 text-base font-medium";

export default function AutoblogPanel({ config, covers, timezones, heartbeat, today, next, checks, runs, posts }: Props) {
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
                      {next.retry ? "New try for today" : "Today's run"} starts within <span className="text-paper">5 minutes</span> → publish{" "}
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
              The clock runs on the live site (a Netlify scheduled function that checks every 5 minutes). It starts after you deploy; on your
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
                  <option value={48}>Last 2 days</option>
                  <option value={72}>Last 3 days</option>
                  <option value={168}>Last 7 days</option>
                </select>
              </LabeledInput>
            </div>
          </div>
        </section>

        {/* ───────── Sources ───────── */}
        <Sources feeds={cfg.feeds} onChange={(f) => set("feeds", f)} />

        {/* ───────── Covers ───────── */}
        <Covers covers={covers} mode={cfg.coverMode} onMode={(m) => set("coverMode", m)} />
      </div>

      {/* ───────── Right column: run now + history ───────── */}
      <div className="min-w-0 space-y-6 xl:sticky xl:top-6 xl:self-start">
        <RunNow onDone={() => router.refresh()} />
        <History runs={runs} posts={posts} fmt={fmt} />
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

function Sources({ feeds, onChange }: { feeds: Feed[]; onChange: (f: Feed[]) => void }) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [busy, start] = useTransition();
  const [open, setOpen] = useState(false);
  const enabled = feeds.filter((f) => f.enabled).length;

  const update = (i: number, patch: Partial<Feed>) => onChange(feeds.map((f, n) => (n === i ? { ...f, ...patch } : f)));

  function add() {
    const u = url.trim();
    if (!u) return;
    if (feeds.some((f) => f.url === u)) return toast.error("That source is already in the list.");
    start(async () => {
      const r = await testSource(u);
      if (r.error) return void toast.error(r.error);
      onChange([...feeds, { url: u, label: label.trim() || new URL(u).hostname.replace(/^www\./, ""), enabled: true }]);
      setUrl("");
      setLabel("");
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
      <p className="mt-1 text-sm text-dim">RSS / Atom feeds the site reads each morning. Official blogs give the most reliable facts.</p>

      <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line">
        {(open ? feeds : feeds.slice(0, 6)).map((f, i) => (
          <li key={f.url} className="flex items-center gap-3 bg-ink/40 px-3 py-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={f.enabled}
              aria-label={`Use ${f.label}`}
              onClick={() => update(i, { enabled: !f.enabled })}
              className={`relative h-5 w-9 shrink-0 rounded-full border transition ${f.enabled ? "border-volt bg-volt" : "border-line bg-ink-3"}`}
            >
              <span className={`absolute top-0.5 left-0.5 size-3.5 rounded-full transition-transform ${f.enabled ? "translate-x-4 bg-ink" : "bg-paper"}`} />
            </button>
            <div className="min-w-0 flex-1">
              <input
                value={f.label}
                onChange={(e) => update(i, { label: e.target.value })}
                className={`w-full bg-transparent text-sm outline-none ${f.enabled ? "" : "text-dim"}`}
                aria-label="Source name"
              />
              <p className="truncate font-mono text-[11px] text-dim">{f.url}</p>
            </div>
            <button type="button" onClick={() => test(f.url)} disabled={busy} className="rounded-md px-2 py-1 text-xs text-dim hover:bg-ink-3 hover:text-paper">
              Test
            </button>
            <button type="button" aria-label={`Remove ${f.label}`} onClick={() => onChange(feeds.filter((_, n) => n !== i))} className="rounded-md p-1.5 text-dim hover:bg-ink-3 hover:text-red-300">
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      {feeds.length > 6 && (
        <button type="button" onClick={() => setOpen((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-xs text-dim hover:text-paper">
          {open ? "Show fewer" : `Show all ${feeds.length}`} <ChevronDown className={`size-3.5 transition ${open ? "rotate-180" : ""}`} />
        </button>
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

function Covers({ covers, mode, onMode }: { covers: Cover[]; mode: AutoblogConfig["coverMode"]; onMode: (m: AutoblogConfig["coverMode"]) => void }) {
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
          <ImagePlus className="size-4 text-volt" /> Cover photos
        </h2>
        <span className="font-mono text-xs text-dim">{covers.length} in library</span>
      </div>
      <p className="mt-1 text-sm text-dim">
        Real photos the AI chooses from (by their description). Each post gets its own copy, and recently used photos are skipped.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {(
          [
            ["library", "Photo library", "Real photos below (works with the free Gemini key)."],
            ["ai", "Generate with Gemini", "Needs billing on your Gemini key; falls back to the library."],
          ] as const
        ).map(([id, title, desc]) => (
          <button
            key={id}
            type="button"
            onClick={() => onMode(id)}
            className={`rounded-xl border p-3 text-left transition ${mode === id ? "border-volt/60 bg-volt/[0.06]" : "border-line hover:border-paper/25"}`}
          >
            <span className="text-sm font-medium">{title}</span>
            <span className="mt-0.5 block text-xs text-dim">{desc}</span>
          </button>
        ))}
      </div>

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
      for (let i = 0; i < 12; i++) {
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

function History({ runs, posts, fmt }: { runs: RunView[]; posts: Props["posts"]; fmt: (iso: string, withDate?: boolean) => string }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [, start] = useTransition();
  const list = useMemo(() => runs, [runs]);

  return (
    <section className={card}>
      <h2 className={h2}>
        <Newspaper className="size-4 text-volt" /> Run history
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
    </section>
  );
}
