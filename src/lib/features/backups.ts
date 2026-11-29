import "server-only";
import { createHash } from "node:crypto";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { creds } from "@/lib/cloudinary";
import { escapeHtml, notifyOwner } from "@/lib/mailer";
import { EMAIL_RE, audit } from "@/lib/security";
import { SETTINGS_BY_KEY } from "@/lib/settings-registry";
import { clearSettingsMemo, getSetting } from "@/lib/settings";
import { TIMEZONES, zonedInstant, zonedNow } from "@/lib/autoblog/config";

/**
 * Backups (feature 5).
 *
 * - A backup is one JSON file with EVERY table exactly as stored (encrypted settings stay encrypted) — content,
 *   inbox, settings, auto-blog history, analytics, AI chat logs, uptime history and the security log. Only
 *   `rate_limits` is left out: short-lived counters that expire within the hour.
 * - Cloud copies go to Cloudinary as PRIVATE raw files in portfolio/backups/ (only signed requests can read them);
 *   the newest `keep` are kept.
 * - Automatic backups run once a day at a set time (default 12:00 am, Asia/Dhaka), made by the 5-minute scheduler.
 *   The time, time zone, on/off and how many to keep are set in Admin → Backups.
 * - Restore only ever INSERTS rows that are missing (ON CONFLICT DO NOTHING) — it never deletes or overwrites.
 */

export const BACKUP_FORMAT = "sakebul-backup";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 15 * 1024 * 1024;

const FOLDER = "portfolio/backups";
const RETRY_MS = 3_600_000; // after a failed automatic backup, try again an hour later

const LAST_KEY = "backup.last"; // ISO time of the last SUCCESSFUL backup (any kind)
const LAST_AUTO_KEY = "backup.lastAuto"; // ISO time of the last successful AUTOMATIC backup
const RESULT_KEY = "backup.lastResult"; // JSON LastResult of the last attempt
const ALERT_KEY = "backup.alerted"; // set once we've emailed about a failing automatic backup
const LOCK_KEY = "backup.lock"; // ISO expiry — stops two backups running at once
const SCHEDULE_KEY = "backup.schedule"; // JSON BackupSchedule

/** Automatic backup schedule (Admin → Backups). `time` is "HH:MM" (24 h) in `timezone`. */
export type BackupSchedule = { enabled: boolean; time: string; timezone: string; keep: number };
export const DEFAULT_SCHEDULE: BackupSchedule = { enabled: true, time: "00:00", timezone: "Asia/Dhaka", keep: 14 };
export const KEEP_OPTIONS = [7, 14, 30] as const;
export const BACKUP_TIMEZONES = TIMEZONES;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Cleans up a schedule from storage or the admin form (anything invalid falls back to the default). */
export function normalizeSchedule(input: unknown): BackupSchedule {
  const s = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof BackupSchedule, unknown>>;
  return {
    enabled: typeof s.enabled === "boolean" ? s.enabled : DEFAULT_SCHEDULE.enabled,
    time: typeof s.time === "string" && HHMM.test(s.time) ? s.time : DEFAULT_SCHEDULE.time,
    timezone: typeof s.timezone === "string" && TIMEZONES.includes(s.timezone) ? s.timezone : DEFAULT_SCHEDULE.timezone,
    keep: KEEP_OPTIONS.includes(Number(s.keep) as (typeof KEEP_OPTIONS)[number]) ? Number(s.keep) : DEFAULT_SCHEDULE.keep,
  };
}

export async function getSchedule(): Promise<BackupSchedule> {
  const raw = await getSetting(SCHEDULE_KEY);
  if (!raw) return DEFAULT_SCHEDULE;
  try {
    return normalizeSchedule(JSON.parse(raw));
  } catch {
    return DEFAULT_SCHEDULE;
  }
}

export async function saveSchedule(input: unknown): Promise<BackupSchedule> {
  const s = normalizeSchedule(input);
  await putSetting(SCHEDULE_KEY, JSON.stringify(s));
  return s;
}

/** Every table that goes into a backup (logs and counters are left out on purpose). */
const TABLES = {
  posts: schema.posts,
  projects: schema.projects,
  jobs: schema.jobs,
  messages: schema.messages,
  messageReplies: schema.messageReplies,
  sentEmails: schema.sentEmails,
  settings: schema.settings,
  testimonials: schema.testimonials,
  subscribers: schema.subscribers,
  autoblogRuns: schema.autoblogRuns,
  pageViews: schema.pageViews,
  chatLogs: schema.chatLogs,
  uptimeChecks: schema.uptimeChecks,
  auditLog: schema.auditLog,
} as const;

export type BackupTable = keyof typeof TABLES;
export const BACKUP_TABLES = Object.keys(TABLES) as BackupTable[];

/** Tables the admin can restore from a file. */
export const RESTORABLE_TABLES = [
  "posts",
  "projects",
  "jobs",
  "testimonials",
  "subscribers",
  "messages",
  "messageReplies",
  "sentEmails",
  "settings",
  "autoblogRuns",
  "pageViews",
  "chatLogs",
  "uptimeChecks",
] as const; // the security log (auditLog) is backed up but never restored — a file must not be able to forge it
export type RestorableTable = (typeof RESTORABLE_TABLES)[number];

/** Runtime/state settings that must never be brought back from an old file. */
/** Feature configs (outside the settings registry) that a backup may bring back. */
const RESTORABLE_CONFIG = new Set(["autoblog.config", "autoblog.covers", "newsletter.config"]);

/**
 * Which settings rows a backup may restore. A tampered backup file must not be able to plant a password
 * hash, sign-in state or a mislabelled secret, so only:
 *  - keys from the settings registry, encrypted exactly when the registry says the value is secret,
 *    with the same checks as the Settings page (length, http(s) links, email format);
 *  - a few feature configs (valid JSON, never encrypted).
 * Never auth.* (password, sign-in state) or runtime state (backup.*, maintenance.*, locks, history…).
 */
function restorableSetting(c: Record<string, unknown>) {
  const key = String(c.key);
  const value = c.value;
  const encrypted = c.encrypted === true;
  if (typeof value !== "string" || value.length > 200_000) return false;
  const def = SETTINGS_BY_KEY[key];
  if (def) {
    if (encrypted !== Boolean(def.secret)) return false;
    if (def.secret) return true; // stays encrypted; unreadable with a different key → simply ignored
    if (value.length > 2000) return false;
    if (def.type === "url" && value && !/^https?:\/\/[^\s]+$/i.test(value)) return false;
    if (def.type === "email" && value && !EMAIL_RE.test(value)) return false;
    return true;
  }
  if (!RESTORABLE_CONFIG.has(key) || encrypted) return false;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    // A backup file must not be able to turn on unattended publishing or LinkedIn sharing (or slip in its
    // own news feeds): a restored auto-blog config always comes back as "draft for review", sharing off.
    if (key === "autoblog.config") {
      const cfg = parsed as Record<string, unknown>;
      cfg.mode = "draft";
      cfg.shareLinkedIn = false;
      c.value = JSON.stringify(cfg);
    }
    return true;
  } catch {
    return false;
  }
}

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  site: string;
  counts: Record<BackupTable, number>;
  /** Older backups may lack some tables (added later) — hence Partial. */
  tables: Partial<Record<BackupTable, Record<string, unknown>[]>>;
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
  // Everything the admin shows is backed up, so a restore into an empty database brings the whole site back.
  const [posts, projects, jobs, messages, messageReplies, sentEmails, settings, testimonials, subscribers] = await Promise.all([
    db.select().from(schema.posts),
    db.select().from(schema.projects),
    db.select().from(schema.jobs),
    db.select().from(schema.messages),
    db.select().from(schema.messageReplies),
    db.select().from(schema.sentEmails),
    db.select().from(schema.settings), // AS STORED — encrypted values stay encrypted
    db.select().from(schema.testimonials),
    db.select().from(schema.subscribers),
  ]);
  const [autoblogRuns, pageViews, chatLogs, uptimeChecks, auditLog, site] = await Promise.all([
    db.select().from(schema.autoblogRuns),
    db.select().from(schema.pageViews),
    db.select().from(schema.chatLogs),
    db.select().from(schema.uptimeChecks),
    db.select().from(schema.auditLog),
    getSetting("seo.siteUrl"),
  ]);
  const tables = {
    posts,
    projects,
    jobs,
    messages,
    messageReplies,
    sentEmails,
    settings,
    testimonials,
    subscribers,
    autoblogRuns,
    pageViews,
    chatLogs,
    uptimeChecks,
    auditLog,
  };
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    site,
    counts: Object.fromEntries(BACKUP_TABLES.map((t) => [t, (tables as Record<string, unknown[]>)[t]?.length ?? 0])) as Record<BackupTable, number>,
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

/** Keeps the newest `keep` backups (Admin → Backups); deletes the rest. */
async function prune() {
  const { keep } = await getSchedule();
  const all = await listCloudBackups();
  const old = all.slice(keep).map((b) => b.id);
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
    if (trigger === "auto") await putSetting(LAST_AUTO_KEY, at.toISOString());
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

/** The scheduled moment on the zone-local day of `at`. */
const slotOn = (s: BackupSchedule, at: Date) => zonedInstant(zonedNow(s.timezone, at).date, s.time, s.timezone);

/** The most recent scheduled moment at or before `now` (today's, or yesterday's if today's hasn't come yet). */
export function latestSlot(s: BackupSchedule, now = new Date()) {
  const today = slotOn(s, now);
  return today <= now ? today : slotOn(s, new Date(now.getTime() - 86_400_000));
}

/** The first scheduled moment after `now`. */
export function nextSlot(s: BackupSchedule, now = new Date()) {
  const today = slotOn(s, now);
  return today > now ? today : slotOn(s, new Date(now.getTime() + 86_400_000));
}

/**
 * When the scheduler should next make the automatic backup. null = it's due now (on the next scheduler run).
 * One automatic backup per scheduled day: due once the scheduled time has passed and today's hasn't been made yet
 * (so a missed run catches up as soon as the scheduler runs again). Manual backups don't count.
 * After a failed automatic attempt it waits an hour before trying again.
 */
export function nextAttempt(s: BackupSchedule, lastAuto: string, result: LastResult | null, now = new Date()): Date | null {
  const slot = latestSlot(s, now);
  if (lastAuto && Date.parse(lastAuto) >= slot.getTime()) return nextSlot(s, now);
  if (result && !result.ok && result.trigger === "auto" && Date.parse(result.at) >= slot.getTime()) {
    const retry = Date.parse(result.at) + RETRY_MS;
    if (retry > now.getTime()) return new Date(retry);
  }
  return null;
}

/** Last automatic backup; before daily scheduling existed only "last backup" was stored, so fall back to it. */
async function lastAutoBackup() {
  const [auto, any] = await Promise.all([getSetting(LAST_AUTO_KEY), getSetting(LAST_KEY)]);
  return auto || any;
}

export async function backupStatus() {
  const [last, lastAuto, raw, c, schedule] = await Promise.all([getSetting(LAST_KEY), lastAutoBackup(), getSetting(RESULT_KEY), creds(), getSchedule()]);
  const lastResult = parseResult(raw);
  return {
    last: last || null,
    lastResult,
    next: schedule.enabled ? (nextAttempt(schedule, lastAuto, lastResult)?.toISOString() ?? null) : null,
    cloudReady: Boolean(c),
    keep: schedule.keep,
    schedule,
  };
}
export type BackupStatus = Awaited<ReturnType<typeof backupStatus>>;

/**
 * Called by the scheduler every ~5 minutes. Makes the daily cloud backup once its scheduled time has passed.
 * If an automatic backup fails, it retries hourly and emails the owner once (until a backup succeeds again).
 */
export async function scheduledBackupIfDue(): Promise<string> {
  if (!db) return "backups: no database";
  const schedule = await getSchedule();
  if (!schedule.enabled) return "backups: automatic backups are off";
  const [lastAuto, raw] = await Promise.all([lastAutoBackup(), getSetting(RESULT_KEY)]);
  const next = nextAttempt(schedule, lastAuto, parseResult(raw));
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
          `<p>The daily automatic backup of your site couldn't be saved to Cloudinary.</p>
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
/** Script-like link schemes a crafted backup could hide in a URL field. */
const UNSAFE_SCHEME = /^\s*(javascript|vbscript|data|file):/i;

function cleanRow(table: PgTable, row: unknown): Record<string, unknown> | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const src = row as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [prop, col] of Object.entries(getTableColumns(table)) as [string, PgColumn][]) {
    const r = coerce(col, src[prop]);
    if (!r.ok) return null;
    if (r.value !== undefined) out[prop] = r.value;
  }
  // Same rules as the editors for anything that becomes a link or an image: no script/data schemes, and
  // fields named *Url / *url / link / live / href must be https:// (or a path on this site).
  for (const [prop, v] of Object.entries(out)) {
    if (typeof v !== "string" || !v) continue;
    const urlish = /url$|^(link|live|href|website)$/i.test(prop);
    if (urlish && UNSAFE_SCHEME.test(v)) return null;
    if (urlish && !/^(https?:\/\/|\/(?!\/))/i.test(v.trim())) return null;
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
    else if (name === "settings" && !restorableSetting(c)) skippedState++;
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
