import "server-only";
import { createHash } from "node:crypto";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { creds } from "@/lib/cloudinary";
import { escapeHtml, notifyOwner } from "@/lib/mailer";
import { audit } from "@/lib/security";
import { clearSettingsMemo, getSetting } from "@/lib/settings";

/**
 * Backups (feature 5).
 *
 * - A backup is one JSON file with every content table exactly as stored (encrypted settings stay encrypted).
 * - Cloud copies go to Cloudinary as PRIVATE raw files in portfolio/backups/ (only signed requests can read them);
 *   the newest KEEP are kept. The scheduler makes one automatically every 7 days.
 * - Restore only ever INSERTS rows that are missing (ON CONFLICT DO NOTHING) — it never deletes or overwrites.
 */

export const BACKUP_FORMAT = "sakebul-backup";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 15 * 1024 * 1024;

const FOLDER = "portfolio/backups";
const KEEP = 8;
const EVERY_MS = 7 * 24 * 3_600_000;
const RETRY_MS = 3_600_000; // after a failed automatic backup, try again an hour later

const LAST_KEY = "backup.last"; // ISO time of the last SUCCESSFUL backup
const RESULT_KEY = "backup.lastResult"; // JSON LastResult of the last attempt
const ALERT_KEY = "backup.alerted"; // set once we've emailed about a failing automatic backup
const LOCK_KEY = "backup.lock"; // ISO expiry — stops two backups running at once

/** Every table that goes into a backup (logs and counters are left out on purpose). */
const TABLES = {
  posts: schema.posts,
  projects: schema.projects,
  jobs: schema.jobs,
  messages: schema.messages,
  settings: schema.settings,
  testimonials: schema.testimonials,
  subscribers: schema.subscribers,
  autoblogRuns: schema.autoblogRuns,
} as const;

export type BackupTable = keyof typeof TABLES;
export const BACKUP_TABLES = Object.keys(TABLES) as BackupTable[];

/** Tables the admin can restore from a file. */
export const RESTORABLE_TABLES = ["posts", "projects", "jobs", "testimonials", "subscribers", "messages", "settings"] as const;
export type RestorableTable = (typeof RESTORABLE_TABLES)[number];

/** Runtime/state settings that must never be brought back from an old file. */
const SKIP_SETTING = (key: string) => key.startsWith("backup.") || key.startsWith("maintenance.") || key === "auth.sessionEpoch";

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  site: string;
  counts: Record<BackupTable, number>;
  tables: Record<BackupTable, Record<string, unknown>[]>;
};

export type LastResult = {
  ok: boolean;
  at: string;
  trigger: "auto" | "manual";
  publicId?: string;
  bytes?: number;
  counts?: Record<string, number>;
  error?: string;
};

export type CloudBackup = { id: string; name: string; bytes: number; createdAt: string };

/* ───────── helpers ───────── */

async function putSetting(key: string, value: string) {
  if (!db) throw new Error("Database not connected.");
  await db
    .insert(schema.settings)
    .values({ key, value, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  clearSettingsMemo();
}

/** Atomically takes the backup lock (one row in settings holding an expiry time). */
async function claimLock(ms = 5 * 60_000) {
  if (!db) return false;
  const until = new Date(Date.now() + ms).toISOString();
  const rows = await db
    .insert(schema.settings)
    .values({ key: LOCK_KEY, value: until, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: until, updatedAt: new Date() },
      setWhere: sql`${schema.settings.value} < ${new Date().toISOString()}`,
    })
    .returning({ key: schema.settings.key });
  return rows.length > 0;
}

async function releaseLock() {
  await putSetting(LOCK_KEY, "").catch(() => {});
}

/** Cloudinary signature: SHA-1 of the alphabetically-sorted params joined with &, plus the API secret. */
function sign(params: Record<string, string | number>, secret: string) {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(base + secret).digest("hex");
}

type Creds = NonNullable<Awaited<ReturnType<typeof creds>>>;

async function cloud(): Promise<Creds> {
  const c = await creds();
  if (!c) throw new Error("Cloudinary isn't configured (Settings → Media).");
  return c;
}

const basicAuth = (c: Creds) => `Basic ${Buffer.from(`${c.apiKey}:${c.secret}`).toString("base64")}`;

/** Only our own backup files can be downloaded or deleted. */
export function isBackupId(id: unknown): id is string {
  return typeof id === "string" && id.length <= 200 && /^portfolio\/backups\/[A-Za-z0-9_-]+(\.json)?$/.test(id);
}

/** "2026-11-19-1559" (UTC) */
function stamp(d: Date, seconds = false) {
  const iso = d.toISOString();
  return `${iso.slice(0, 10)}-${iso.slice(11, 13)}${iso.slice(14, 16)}${seconds ? iso.slice(17, 19) : ""}`;
}

export const backupFileName = (d = new Date()) => `sakebul-backup-${stamp(d)}.json`;

/* ───────── creating a backup ───────── */

export async function createBackup(): Promise<BackupFile> {
  if (!db) throw new Error("Database not connected.");
  const [posts, projects, jobs, messages, settings, testimonials, subscribers, autoblogRuns, site] = await Promise.all([
    db.select().from(schema.posts),
    db.select().from(schema.projects),
    db.select().from(schema.jobs),
    db.select().from(schema.messages),
    db.select().from(schema.settings), // AS STORED — encrypted values stay encrypted
    db.select().from(schema.testimonials),
    db.select().from(schema.subscribers),
    db.select().from(schema.autoblogRuns),
    getSetting("seo.siteUrl"),
  ]);
  const tables = { posts, projects, jobs, messages, settings, testimonials, subscribers, autoblogRuns };
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    site,
    counts: Object.fromEntries(BACKUP_TABLES.map((t) => [t, tables[t].length])) as Record<BackupTable, number>,
    // Round-trip through JSON so the in-memory object matches the file exactly (Dates → ISO strings).
    tables: JSON.parse(JSON.stringify(tables)),
  };
}

/* ───────── Cloudinary (private raw files) ───────── */

type UploadOut = { public_id?: string; bytes?: number; existing?: boolean; error?: { message?: string } };

/**
 * POST /raw/upload with type=private. Cloudinary appends the file's extension to a raw public_id,
 * so `backup-2026-11-19-1559` + file `backup-2026-11-19-1559.json` → portfolio/backups/backup-2026-11-19-1559.json.
 */
async function upload(c: Creds, json: string, name: string): Promise<UploadOut> {
  const params = { folder: FOLDER, overwrite: "false", public_id: name, timestamp: Math.round(Date.now() / 1000), type: "private" };
  const body = new FormData();
  for (const [k, v] of Object.entries(params)) body.append(k, String(v));
  body.append("api_key", c.apiKey);
  body.append("signature", sign(params, c.secret));
  body.append("file", new Blob([json], { type: "application/json" }), `${name}.json`);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/raw/upload`, { method: "POST", body, signal: AbortSignal.timeout(60_000) });
  const out = (await res.json().catch(() => ({}))) as UploadOut;
  if (!res.ok || !out.public_id) throw new Error(out.error?.message || `Cloudinary upload failed (HTTP ${res.status})`);
  return out;
}

type ListOut = { resources?: { public_id: string; bytes: number; created_at: string }[]; error?: { message?: string } };

export async function listCloudBackups(): Promise<CloudBackup[]> {
  const c = await cloud();
  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${c.cloud}/resources/raw/private?prefix=${encodeURIComponent(`${FOLDER}/`)}&max_results=100`,
    { headers: { authorization: basicAuth(c) }, cache: "no-store", signal: AbortSignal.timeout(20_000) },
  );
  const out = (await res.json().catch(() => ({}))) as ListOut;
  if (!res.ok) throw new Error(out.error?.message || `Cloudinary HTTP ${res.status}`);
  return (out.resources ?? [])
    .filter((r) => isBackupId(r.public_id))
    .map((r) => ({ id: r.public_id, name: r.public_id.slice(FOLDER.length + 1), bytes: r.bytes, createdAt: r.created_at }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteCloudBackups(ids: string[]) {
  const safe = ids.filter(isBackupId);
  if (!safe.length) return 0;
  const c = await cloud();
  const qs = safe.map((id) => `public_ids[]=${encodeURIComponent(id)}`).join("&");
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/resources/raw/private?${qs}`, {
    method: "DELETE",
    headers: { authorization: basicAuth(c) },
    signal: AbortSignal.timeout(20_000),
  });
  const out = (await res.json().catch(() => ({}))) as { deleted?: Record<string, string>; error?: { message?: string } };
  if (!res.ok) throw new Error(out.error?.message || `Cloudinary HTTP ${res.status}`);
  return Object.values(out.deleted ?? {}).filter((v) => v === "deleted").length;
}

/**
 * Signed private download link (valid `ttlSec`):
 *   https://api.cloudinary.com/v1_1/<cloud>/raw/download?public_id=…&type=private&timestamp=…&attachment=true&expires_at=…&api_key=…&signature=…
 * Every param except api_key is signed.
 */
export async function signedDownloadUrl(id: string, ttlSec = 600) {
  if (!isBackupId(id)) throw new Error("Unknown backup.");
  const c = await cloud();
  const now = Math.round(Date.now() / 1000);
  const params = { attachment: "true", expires_at: now + ttlSec, public_id: id, timestamp: now, type: "private" };
  const qs = new URLSearchParams({
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
    api_key: c.apiKey,
    signature: sign(params, c.secret),
  });
  return `https://api.cloudinary.com/v1_1/${c.cloud}/raw/download?${qs}`;
}

/** Keeps the newest KEEP backups; deletes the rest. */
async function prune() {
  const all = await listCloudBackups();
  const old = all.slice(KEEP).map((b) => b.id);
  return old.length ? deleteCloudBackups(old) : 0;
}

/** Makes a backup and stores it in Cloudinary. Records the result in settings. */
export async function cloudBackup(trigger: "auto" | "manual"): Promise<LastResult> {
  if (!db) throw new Error("Database not connected.");
  if (!(await claimLock())) throw new Error("A backup is already running — try again in a minute.");
  const at = new Date();
  try {
    const c = await cloud();
    const data = await createBackup();
    const json = JSON.stringify(data);
    let out = await upload(c, json, `backup-${stamp(at)}`);
    // overwrite=false: a backup from the same minute already exists → keep it and add one with seconds.
    if (out.existing) out = await upload(c, json, `backup-${stamp(at, true)}`);

    let pruned = 0;
    try {
      pruned = await prune();
    } catch (err) {
      console.warn("[backups] prune failed", (err as Error).message);
    }

    const result: LastResult = { ok: true, at: at.toISOString(), trigger, publicId: out.public_id, bytes: out.bytes ?? Buffer.byteLength(json), counts: data.counts };
    await putSetting(LAST_KEY, at.toISOString());
    await putSetting(RESULT_KEY, JSON.stringify(result));
    await putSetting(ALERT_KEY, "");
    await audit("backup_created", true, `${trigger} · ${out.public_id} · ${Math.round(Buffer.byteLength(json) / 1024)} KB${pruned ? ` · ${pruned} old removed` : ""}`);
    return result;
  } catch (err) {
    const error = (err as Error).message.slice(0, 300);
    await putSetting(RESULT_KEY, JSON.stringify({ ok: false, at: at.toISOString(), trigger, error } satisfies LastResult)).catch(() => {});
    await audit("backup_failed", false, `${trigger} · ${error}`);
    throw err;
  } finally {
    await releaseLock();
  }
}

/* ───────── status + schedule ───────── */

function parseResult(raw: string): LastResult | null {
  try {
    const r = JSON.parse(raw) as LastResult;
    return r && typeof r.at === "string" ? r : null;
  } catch {
    return null;
  }
}

/** When the scheduler will next try (null = on its next run). */
function nextAttempt(last: string, result: LastResult | null) {
  const due = last ? Date.parse(last) + EVERY_MS : 0;
  const retry = result && !result.ok && result.trigger === "auto" ? Date.parse(result.at) + RETRY_MS : 0;
  const t = Math.max(due, retry);
  return t > Date.now() ? new Date(t) : null;
}

export async function backupStatus() {
  const [last, raw, c] = await Promise.all([getSetting(LAST_KEY), getSetting(RESULT_KEY), creds()]);
  const lastResult = parseResult(raw);
  return {
    last: last || null,
    lastResult,
    next: nextAttempt(last, lastResult)?.toISOString() ?? null,
    cloudReady: Boolean(c),
    keep: KEEP,
  };
}
export type BackupStatus = Awaited<ReturnType<typeof backupStatus>>;

/**
 * Called by the scheduler every ~5 minutes. Makes a cloud backup when the last good one is ≥ 7 days old.
 * If an automatic backup fails, it retries hourly and emails the owner once (until a backup succeeds again).
 */
export async function weeklyBackupIfDue(): Promise<string> {
  if (!db) return "backups: no database";
  const [last, raw] = await Promise.all([getSetting(LAST_KEY), getSetting(RESULT_KEY)]);
  const next = nextAttempt(last, parseResult(raw));
  if (next) return `backups: not due (next ${next.toISOString()})`;
  if (!(await creds())) return "backups: Cloudinary not configured";

  try {
    const r = await cloudBackup("auto");
    return `backups: saved ${r.publicId} (${Math.round((r.bytes ?? 0) / 1024)} KB)`;
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.startsWith("A backup is already running")) return "backups: already running";
    if (!(await getSetting(ALERT_KEY))) {
      try {
        const sent = await notifyOwner(
          "Automatic backup failed",
          `<p>The weekly backup of your site couldn't be saved to Cloudinary.</p>
<p style="padding:12px;background:#fff4f4;border-radius:8px;font-family:monospace;font-size:13px">${escapeHtml(msg)}</p>
<p>It will try again every hour. You can also download a backup by hand from <b>Admin → Backups</b>.</p>`,
        );
        if (sent) await putSetting(ALERT_KEY, new Date().toISOString());
      } catch (e) {
        console.warn("[backups] alert email failed", (e as Error).message);
      }
    }
    return `backups: failed — ${msg}`;
  }
}

/* ───────── restore (insert missing rows only) ───────── */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks one value against its column and converts ISO strings back to Dates. `undefined` = use the DB default. */
function coerce(col: PgColumn, v: unknown): { ok: true; value: unknown } | { ok: false } {
  if (v === undefined || v === null) {
    if (v === undefined && col.hasDefault) return { ok: true, value: undefined };
    return col.notNull ? { ok: false } : { ok: true, value: null };
  }
  switch (col.dataType) {
    case "date": {
      if (typeof v !== "string") return { ok: false };
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? { ok: false } : { ok: true, value: d };
    }
    case "string": {
      if (typeof v !== "string") return { ok: false };
      if (col.columnType === "PgUUID" && !UUID.test(v)) return { ok: false };
      const max = (col as unknown as { length?: number }).length;
      if (typeof max === "number" && v.length > max) return { ok: false };
      return { ok: true, value: v };
    }
    case "number":
      return typeof v === "number" && Number.isInteger(v) && Math.abs(v) < 2 ** 31 ? { ok: true, value: v } : { ok: false };
    case "boolean":
      return typeof v === "boolean" ? { ok: true, value: v } : { ok: false };
    case "array":
      return Array.isArray(v) && v.every((x) => typeof x === "string") ? { ok: true, value: v } : { ok: false };
    default:
      return { ok: false };
  }
}

/** Validates a row against the table's columns. Unknown keys are dropped. Returns null when the row is unusable. */
function cleanRow(table: PgTable, row: unknown): Record<string, unknown> | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const src = row as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [prop, col] of Object.entries(getTableColumns(table)) as [string, PgColumn][]) {
    const r = coerce(col, src[prop]);
    if (!r.ok) return null;
    if (r.value !== undefined) out[prop] = r.value;
  }
  return out;
}

export type RestoreResult = { inserted: number; skipped: number; invalid: number; insertedKeys: string[] };

/**
 * Inserts the rows that don't exist yet. Anything that clashes with an existing row (same id — or same slug,
 * email or key) is skipped by ON CONFLICT DO NOTHING, so existing data is never changed or deleted.
 */
export async function restoreRows(name: RestorableTable, rows: unknown[]): Promise<RestoreResult> {
  if (!db) throw new Error("Database not connected.");
  if (!RESTORABLE_TABLES.includes(name)) throw new Error("This table can't be restored.");
  const table: PgTable = TABLES[name];
  const pk: PgColumn = name === "settings" ? schema.settings.key : (TABLES[name] as unknown as { id: PgColumn }).id;
  const pkProp = name === "settings" ? "key" : "id";

  let invalid = 0;
  let skippedState = 0;
  const clean: Record<string, unknown>[] = [];
  for (const r of rows) {
    const c = cleanRow(table, r);
    if (!c || typeof c[pkProp] !== "string") invalid++;
    else if (name === "settings" && SKIP_SETTING(c.key as string)) skippedState++;
    else clean.push(c);
  }

  const insertedKeys: string[] = [];
  for (let i = 0; i < clean.length; i += 100) {
    const chunk = clean.slice(i, i + 100);
    const out = await db
      .insert(table)
      .values(chunk as never)
      .onConflictDoNothing()
      .returning({ k: pk });
    for (const r of out) insertedKeys.push(String(r.k));
  }
  if (name === "settings" && insertedKeys.length) clearSettingsMemo();
  return { inserted: insertedKeys.length, skipped: clean.length - insertedKeys.length + skippedState, invalid, insertedKeys };
}
