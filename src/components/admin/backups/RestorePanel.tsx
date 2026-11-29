"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArchiveRestore, CircleAlert, FileJson, Info, LoaderCircle, X } from "lucide-react";
import { restoreBatch } from "@/app/admin/backups-actions";
import { LocalTime, card, h2, kb } from "./shared";

const FORMAT = "sakebul-backup";
const VERSION = 1;
const MAX_BYTES = 15 * 1024 * 1024;

/** Restorable tables, in restore order, with their default choice. */
const OPTIONS = [
  { key: "posts", label: "Blog posts", on: true },
  { key: "projects", label: "Projects", on: true },
  { key: "jobs", label: "Experience", on: true },
  { key: "testimonials", label: "Testimonials", on: true },
  { key: "subscribers", label: "Subscribers", on: true },
  { key: "messages", label: "Messages (inbox)", on: false },
  { key: "messageReplies", label: "Message replies", on: false },
  { key: "sentEmails", label: "Sent emails", on: false },
  { key: "settings", label: "Settings", on: false },
  { key: "autoblogRuns", label: "Auto-blog run history", on: true },
  { key: "pageViews", label: "Analytics (page views)", on: true },
  { key: "chatLogs", label: "AI chat questions", on: true },
  { key: "uptimeChecks", label: "Uptime history", on: true },
  { key: "auditLog", label: "Security log", on: true },
] as const;
type Key = (typeof OPTIONS)[number]["key"];

type Parsed = { name: string; size: number; createdAt: string; site: string; tables: Record<string, unknown[]> };
type Outcome = { inserted: number; skipped: number; invalid: number; error?: string };

/** Splits rows into batches that stay well under the ~1 MB Server Action body limit. */
function batches(rows: unknown[], maxBytes = 600_000, maxRows = 200) {
  const enc = new TextEncoder();
  const out: unknown[][] = [];
  let cur: unknown[] = [];
  let size = 0;
  for (const r of rows) {
    const s = enc.encode(JSON.stringify(r)).length;
    if (cur.length && (size + s > maxBytes || cur.length >= maxRows)) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(r);
    size += s;
  }
  if (cur.length) out.push(cur);
  return out;
}

export default function RestorePanel() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Parsed | null>(null);
  const [error, setError] = useState("");
  const [pick, setPick] = useState<Record<Key, boolean>>(() => Object.fromEntries(OPTIONS.map((o) => [o.key, o.on])) as Record<Key, boolean>);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<Partial<Record<Key, Outcome>> | null>(null);

  function reset() {
    setFile(null);
    setError("");
    setResults(null);
    if (input.current) input.current.value = "";
  }

  async function choose(f: File | undefined) {
    setError("");
    setResults(null);
    setFile(null);
    if (!f) return;
    if (f.size > MAX_BYTES) return setError(`That file is ${kb(f.size)} — backups can be at most 15 MB.`);
    try {
      const data = JSON.parse(await f.text()) as { format?: unknown; version?: unknown; createdAt?: unknown; site?: unknown; tables?: unknown };
      if (data?.format !== FORMAT) return setError("This isn't a backup file from this site.");
      if (data.version !== VERSION) return setError(`Unsupported backup version (${String(data.version)}).`);
      if (!data.tables || typeof data.tables !== "object") return setError("The backup file has no tables.");
      const tables: Record<string, unknown[]> = {};
      for (const [k, v] of Object.entries(data.tables as Record<string, unknown>)) if (Array.isArray(v)) tables[k] = v;
      setFile({ name: f.name, size: f.size, createdAt: String(data.createdAt ?? ""), site: String(data.site ?? ""), tables });
    } catch {
      setError("Couldn't read that file — is it a .json backup?");
    }
  }

  async function restore() {
    if (!file) return;
    const chosen = OPTIONS.filter((o) => pick[o.key] && file.tables[o.key]?.length);
    if (!chosen.length) return void toast.error("Nothing to restore — pick at least one table that has rows.");
    const ok = await confirmDialog({
      title: "Restore missing items from this backup?",
      message: "Only items that are missing on the site are added. Nothing existing is changed or deleted.",
      confirmLabel: "Restore missing items",
      tone: "primary",
      icon: "info",
    });
    if (!ok) return;

    setRunning(true);
    const out: Partial<Record<Key, Outcome>> = {};
    setResults(out);
    try {
      for (const o of chosen) {
        const parts = batches(file.tables[o.key] ?? []);
        const sum: Outcome = { inserted: 0, skipped: 0, invalid: 0 };
        for (let i = 0; i < parts.length; i++) {
          setProgress(`${o.label}${parts.length > 1 ? ` (${i + 1}/${parts.length})` : ""}…`);
          let r: Awaited<ReturnType<typeof restoreBatch>>;
          try {
            r = await restoreBatch({ format: FORMAT, version: VERSION }, o.key, parts[i]);
          } catch (err) {
            r = { error: (err as Error).message || "The request failed (the batch may be too large)." };
          }
          if (r.error) {
            sum.error = r.error;
            break;
          }
          sum.inserted += r.inserted ?? 0;
          sum.skipped += r.skipped ?? 0;
          sum.invalid += r.invalid ?? 0;
        }
        out[o.key] = sum;
        setResults({ ...out });
      }
    } catch (err) {
      toast.error((err as Error).message || "Restore failed.");
    } finally {
      setRunning(false);
      setProgress("");
    }
    const added = Object.values(out).reduce((n, r) => n + (r?.inserted ?? 0), 0);
    const failed = Object.values(out).some((r) => r?.error);
    if (failed) toast.error("Some tables couldn't be restored — see below.");
    else toast.success(added ? `Restored ${added} missing item${added === 1 ? "" : "s"}` : "Nothing was missing — your site already has everything.");
    router.refresh();
  }

  const extra = file ? Object.keys(file.tables).filter((k) => !OPTIONS.some((o) => o.key === k)) : [];

  return (
    <section className={card}>
      <h2 className={h2}>
        <ArchiveRestore className="size-4 text-volt" /> Restore from a backup
      </h2>
      <p className="mt-3 flex gap-2 rounded-lg border border-line bg-ink/60 p-3 text-sm leading-relaxed text-dim">
        <Info className="mt-0.5 size-4 shrink-0 text-volt" />
        <span>
          Restore <strong className="font-medium text-paper">only adds what&apos;s missing</strong>. Anything that already exists on the site
          (same ID, or the same slug / email / setting name) is left exactly as it is — nothing is deleted or overwritten. Use it to bring back
          items that were deleted by mistake, or to fill an empty database.
        </span>
      </p>

      <div className="mt-5">
        <input ref={input} id="backup-file" type="file" accept="application/json,.json" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} disabled={running} />
        {!file ? (
          <label
            htmlFor="backup-file"
            className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-line px-6 py-8 text-center text-sm text-dim transition hover:border-volt/50 hover:text-paper"
          >
            <FileJson className="size-6 text-volt" />
            <span>
              <span className="text-paper">Choose a backup file</span> (.json, up to 15 MB)
            </span>
          </label>
        ) : (
          <div className="rounded-xl border border-line bg-ink/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="mt-0.5 text-xs text-dim">
                  {kb(file.size)}
                  {file.createdAt && (
                    <>
                      {" "}· made <LocalTime iso={file.createdAt} />
                    </>
                  )}
                  {file.site && <> · {file.site}</>}
                </p>
              </div>
              <button type="button" onClick={reset} disabled={running} className="rounded-md p-1.5 text-dim hover:bg-ink-3 hover:text-paper" aria-label="Choose another file">
                <X className="size-4" />
              </button>
            </div>

            <fieldset className="mt-4" disabled={running}>
              <legend className="label mb-2">What to restore</legend>
              <ul className="grid gap-2 sm:grid-cols-2">
                {OPTIONS.map((o) => {
                  const n = file.tables[o.key]?.length ?? 0;
                  const r = results?.[o.key];
                  return (
                    <li key={o.key}>
                      <label className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${pick[o.key] && n ? "border-volt/40 bg-volt/5" : "border-line"}`}>
                        <input
                          type="checkbox"
                          checked={pick[o.key]}
                          onChange={(e) => setPick((p) => ({ ...p, [o.key]: e.target.checked }))}
                          className="size-4 accent-volt"
                        />
                        <span className="flex-1">{o.label}</span>
                        <span className="font-mono text-xs text-dim">{n} in file</span>
                      </label>
                      {r && (
                        <p className={`mt-1 px-1 text-xs ${r.error ? "text-red-300" : "text-dim"}`}>
                          {r.error ? (
                            <>Failed: {r.error}</>
                          ) : (
                            <>
                              <span className={r.inserted ? "text-volt" : ""}>+{r.inserted} added</span> · {r.skipped} already there
                              {r.invalid ? <span className="text-amber-300"> · {r.invalid} invalid (ignored)</span> : null}
                            </>
                          )}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            {pick.settings && (
              <p className="mt-3 flex gap-2 text-xs leading-relaxed text-amber-200/90">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                Only setting names that don&apos;t exist yet are added. Secret settings were saved encrypted — they only work if
                SETTINGS_ENCRYPTION_KEY is the same as when the backup was made.
              </p>
            )}
            {extra.length > 0 && <p className="mt-3 text-xs text-dim">Also in the file but not restored from here: {extra.join(", ")}.</p>}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={restore}
                disabled={running}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink transition hover:brightness-95 disabled:opacity-60"
              >
                {running ? <LoaderCircle className="size-4 animate-spin" /> : <ArchiveRestore className="size-4" />}
                {running ? "Restoring…" : "Restore missing items"}
              </button>
              {progress && <span className="text-xs text-dim">{progress}</span>}
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 flex gap-2 text-sm text-red-300">
            <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        )}
      </div>
    </section>
  );
}
