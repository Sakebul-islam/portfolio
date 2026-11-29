import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { SETTINGS, SETTINGS_BY_KEY } from "./settings-registry";

export const SETTINGS_TAG = "settings";

/* ───────── encryption (AES-256-GCM) ───────── */

function encKey() {
  const raw = process.env.SETTINGS_ENCRYPTION_KEY || process.env.ADMIN_SECRET;
  if (!raw) throw new Error("SETTINGS_ENCRYPTION_KEY is not set.");
  return createHash("sha256").update(`settings:${raw}`).digest(); // 32 bytes
}

export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${data.toString("base64url")}`;
}

function decrypt(blob: string) {
  const [v, ivB64, tagB64, data] = blob.split(":");
  if (v !== "v1" || data === undefined) throw new Error("Unknown cipher version");
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  // Exact sizes only: a shortened auth tag would weaken the integrity check.
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Malformed ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", encKey(), iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/* ───────── reading ───────── */

type Row = { value: string; updatedAt: Date };

/**
 * The admin Settings page needs EVERY saved value (to show "Saved here / From .env" badges).
 * That's the only caller allowed to read the whole table — it runs when the owner opens that page,
 * never on the public site, a cron tick or a page-view beacon.
 */
let adminMemo: { at: number; rows: Map<string, Row> } | null = null;

async function allSavedRows(): Promise<Map<string, Row>> {
  if (adminMemo && Date.now() - adminMemo.at < 30_000) return adminMemo.rows;
  const rows = new Map<string, Row>();
  if (db) {
    try {
      for (const r of await db.select().from(schema.settings)) {
        try {
          rows.set(r.key, { value: r.encrypted ? decrypt(r.value) : r.value, updatedAt: r.updatedAt });
        } catch {
          console.warn(`[settings] could not decrypt "${r.key}" — was SETTINGS_ENCRYPTION_KEY changed?`);
        }
      }
    } catch (err) {
      console.warn("[settings] read failed", (err as Error).message);
      return rows; // don't remember a failed read for 30 s
    }
  }
  adminMemo = { at: Date.now(), rows };
  return rows;
}

export function clearSettingsMemo() {
  adminMemo = null;
}

/**
 * ONE saved row, by key — the only DB read the rest of the app needs for a setting.
 * Wrapped in "use cache" + SETTINGS_TAG, so a warm request (or a shared cache handler) costs zero
 * network transfer; saving in Admin → Settings calls updateTag(SETTINGS_TAG) to refresh it.
 * Never used for secrets (see getSetting) so decrypted keys aren't written into a cache store.
 */
async function cachedSettingValue(key: string): Promise<string> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  const { value, ok } = await querySettingValue(key);
  // A failed read falls back to the default; keep that for seconds only, not hours.
  if (ok) cacheLife("content");
  else cacheLife("seconds");
  return value;
}

/** A direct, always-fresh single-row read (no cache, no memo). */
async function readSettingValue(key: string): Promise<string> {
  return (await querySettingValue(key)).value;
}

async function querySettingValue(key: string): Promise<{ value: string; ok: boolean }> {
  if (!db) return { value: "", ok: true };
  try {
    const [r] = await db
      .select({ value: schema.settings.value, encrypted: schema.settings.encrypted })
      .from(schema.settings)
      .where(eq(schema.settings.key, key))
      .limit(1);
    if (!r) return { value: "", ok: true };
    return { value: r.encrypted ? decrypt(r.value) : r.value, ok: true };
  } catch (err) {
    console.warn(`[settings] "${key}" unreadable`, (err as Error).message);
    return { value: "", ok: false };
  }
}

/**
 * For security decisions: reads one setting straight from the database (no 30 s memo, so a sign-out or
 * password change takes effect on every server instance at once) and says whether it could be read.
 * `ok: false` = the database failed or the stored value couldn't be decrypted → callers must deny access
 * rather than fall back to an older password.
 */
export async function getSettingStrict(key: string): Promise<{ ok: true; value: string } | { ok: false }> {
  if (!db) return { ok: true, value: "" };
  try {
    const [r] = await db
      .select({ value: schema.settings.value, encrypted: schema.settings.encrypted })
      .from(schema.settings)
      .where(eq(schema.settings.key, key))
      .limit(1);
    if (!r) return { ok: true, value: "" };
    return { ok: true, value: r.encrypted ? decrypt(r.value) : r.value };
  } catch (err) {
    console.warn(`[settings] "${key}" unreadable — denying access`, (err as Error).message);
    return { ok: false };
  }
}

/**
 * Settings whose values are public/content and change only when you save Settings. These are read
 * on every request and every beacon, so they're cached by tag — a warm hit costs zero DB transfer.
 * Everything else (secrets, and runtime/feature state like autoblog/newsletter/backup/monitor keys and
 * the auth keys) takes the direct single-row path, so a change is seen immediately and secrets never
 * land in a cache store.
 */
const CACHED_GROUPS = new Set(["profile", "social", "status", "features", "seo"]);

function isCacheableSetting(key: string) {
  const def = SETTINGS_BY_KEY[key];
  return Boolean(def && !def.secret && CACHED_GROUPS.has(def.group));
}

/** Admin value → .env fallback → registry default. */
export async function getSetting(key: string): Promise<string> {
  const def = SETTINGS_BY_KEY[key];
  const saved = isCacheableSetting(key) ? await cachedSettingValue(key) : await readSettingValue(key);
  if (saved !== "") return saved;
  if (def?.env && process.env[def.env]) return process.env[def.env]!;
  // Legacy env name for the Gemini key.
  if (key === "ai.geminiKey" && process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  return def?.default ?? "";
}

/**
 * Several CACHEABLE settings in ONE cached query (used by getProfile/getSettings), so a cold miss costs
 * one round-trip instead of one per key. Secrets never pass through here.
 */
async function cachedSettingsBatch(keys: string[]): Promise<Record<string, string>> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  const out: Record<string, string> = {};
  if (!db || !keys.length) {
    cacheLife("content");
    return out;
  }
  try {
    const rows = await db
      .select({ key: schema.settings.key, value: schema.settings.value, encrypted: schema.settings.encrypted })
      .from(schema.settings)
      .where(inArray(schema.settings.key, keys));
    for (const r of rows) out[r.key] = r.encrypted ? decrypt(r.value) : r.value;
    cacheLife("content");
  } catch (err) {
    console.warn("[settings] batch read failed", (err as Error).message);
    cacheLife("seconds"); // defaults stand in for a failed read — retry soon instead of for hours
  }
  return out;
}

/**
 * Several settings at once. Cacheable keys are read in one cached query (zero transfer on a warm hit);
 * the rest are fetched together in one direct query. .env / default fallback is applied per key.
 */
export async function getSettings<K extends string>(keys: K[]): Promise<Record<K, string>> {
  const out = {} as Record<K, string>;
  const cacheable = keys.filter((k) => isCacheableSetting(k));
  const direct = keys.filter((k) => !isCacheableSetting(k));

  const [cachedValues, fresh] = await Promise.all([
    cacheable.length ? cachedSettingsBatch(cacheable) : Promise.resolve({} as Record<string, string>),
    (async () => {
      const map = new Map<string, string>();
      if (!direct.length || !db) return map;
      try {
        const rows = await db
          .select({ key: schema.settings.key, value: schema.settings.value, encrypted: schema.settings.encrypted })
          .from(schema.settings)
          .where(inArray(schema.settings.key, direct as string[]));
        for (const r of rows) {
          try {
            map.set(r.key, r.encrypted ? decrypt(r.value) : r.value);
          } catch {
            console.warn(`[settings] could not decrypt "${r.key}" — was SETTINGS_ENCRYPTION_KEY changed?`);
          }
        }
      } catch (err) {
        console.warn("[settings] read failed", (err as Error).message);
      }
      return map;
    })(),
  ]);

  for (const k of keys) {
    const def = SETTINGS_BY_KEY[k];
    const saved = isCacheableSetting(k) ? cachedValues[k] : fresh.get(k);
    if (saved !== undefined && saved !== "") {
      out[k] = saved;
      continue;
    }
    if (def?.env && process.env[def.env]) out[k] = process.env[def.env]!;
    else if (k === "ai.geminiKey" && process.env.GEMINI_API_KEY) out[k] = process.env.GEMINI_API_KEY;
    else out[k] = def?.default ?? "";
  }
  return out;
}

/**
 * A hint that a secret is saved, without revealing it: "••••dc58" for keys; for a pasted service-account
 * .json, the (non-secret) account email instead of the file's last characters.
 */
function maskSecret(value: string) {
  try {
    const j = JSON.parse(value) as { type?: string; client_email?: string };
    if (j.type === "service_account" && j.client_email) return `Saved: ${j.client_email}`;
  } catch {
    /* not JSON */
  }
  return `••••${value.trim().slice(-4)}`;
}

/** For the admin page: where each value currently comes from, with secrets masked. */
export async function settingsForAdmin() {
  const rows = await allSavedRows();
  return SETTINGS.map((d) => {
    const saved = rows.get(d.key);
    const envVal = d.env ? process.env[d.env] : undefined;
    const value = saved?.value || envVal || d.default || "";
    const source: "admin" | "env" | "default" | "none" = saved?.value ? "admin" : envVal ? "env" : d.default ? "default" : "none";
    return {
      key: d.key,
      source,
      value: d.secret ? "" : value, // secrets never leave the server
      masked: d.secret && value ? maskSecret(value) : "",
      updatedAt: saved?.updatedAt?.toISOString() ?? null,
    };
  });
}

/* ───────── public profile (cached; safe for the browser) ───────── */

export type SiteProfile = {
  name: string;
  role: string;
  email: string;
  phone: string;
  phoneHref: string;
  location: string;
  resume: string;
  socials: { label: string; href: string }[];
  /** Extra profile URLs (Settings → Social → Other profile links) — for structured data only. */
  otherProfiles: string[];
  employerUrl: string;
  available: boolean;
  availableText: string;
  features: { chat: boolean; preloader: boolean; timeTab: boolean; contactForm: boolean };
};

export async function getProfile(): Promise<SiteProfile> {
  "use cache";
  cacheLife("content");
  cacheTag(SETTINGS_TAG);
  const s = await getSettings(SETTINGS.filter((d) => d.public).map((d) => d.key));
  const on = (k: string) => s[k] !== "false";
  const socials = [
    ["GitHub", s["social.github"]],
    ["LinkedIn", s["social.linkedin"]],
    ["Facebook", s["social.facebook"]],
    ["X", s["social.x"]],
    ["Instagram", s["social.instagram"]],
    ["YouTube", s["social.youtube"]],
  ]
    .filter(([, href]) => href)
    .map(([label, href]) => ({ label, href }));
  return {
    name: s["profile.name"],
    role: s["profile.role"],
    email: s["profile.email"],
    phone: s["profile.phone"],
    phoneHref: `tel:${s["profile.phone"].replace(/[^\d+]/g, "")}`,
    location: s["profile.location"],
    resume: s["profile.resume"],
    socials,
    otherProfiles: (s["social.other"] ?? "")
      .split(/[\s,]+/)
      .map((u) => u.trim())
      .filter((u) => /^https:\/\/[^\s]+$/.test(u))
      .slice(0, 20),
    employerUrl: s["profile.employerUrl"] ?? "",
    available: on("status.available"),
    availableText: s["status.text"],
    features: {
      chat: on("feature.chat"),
      preloader: on("feature.preloader"),
      timeTab: on("feature.timeTab"),
      contactForm: on("feature.contactForm"),
    },
  };
}
