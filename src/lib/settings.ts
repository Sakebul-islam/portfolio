import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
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
  const [v, iv, tag, data] = blob.split(":");
  if (v !== "v1") throw new Error("Unknown cipher version");
  const decipher = createDecipheriv("aes-256-gcm", encKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/* ───────── reading ───────── */

type Row = { value: string; updatedAt: Date };
let memo: { at: number; rows: Map<string, Row> } | null = null;

/** Saved settings (decrypted). Memoized for 30 s per server instance; cleared on save. */
async function savedRows(): Promise<Map<string, Row>> {
  if (memo && Date.now() - memo.at < 30_000) return memo.rows;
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
    }
  }
  memo = { at: Date.now(), rows };
  return rows;
}

export function clearSettingsMemo() {
  memo = null;
}

/** Admin value → .env fallback → registry default. */
export async function getSetting(key: string): Promise<string> {
  const def = SETTINGS_BY_KEY[key];
  const saved = (await savedRows()).get(key)?.value;
  if (saved !== undefined && saved !== "") return saved;
  if (def?.env && process.env[def.env]) return process.env[def.env]!;
  // Legacy env name for the Gemini key.
  if (key === "ai.geminiKey" && process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  return def?.default ?? "";
}

export async function getSettings<K extends string>(keys: K[]) {
  const out = {} as Record<K, string>;
  await Promise.all(keys.map(async (k) => (out[k] = await getSetting(k))));
  return out;
}

/** For the admin page: where each value currently comes from, with secrets masked. */
export async function settingsForAdmin() {
  const rows = await savedRows();
  return SETTINGS.map((d) => {
    const saved = rows.get(d.key);
    const envVal = d.env ? process.env[d.env] : undefined;
    const value = saved?.value || envVal || d.default || "";
    const source: "admin" | "env" | "default" | "none" = saved?.value ? "admin" : envVal ? "env" : d.default ? "default" : "none";
    return {
      key: d.key,
      source,
      value: d.secret ? "" : value, // secrets never leave the server
      masked: d.secret && value ? `••••${value.slice(-4)}` : "",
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
  available: boolean;
  availableText: string;
  features: { chat: boolean; preloader: boolean; timeTab: boolean; contactForm: boolean };
};

export async function getProfile(): Promise<SiteProfile> {
  "use cache";
  cacheLife("hours");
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
