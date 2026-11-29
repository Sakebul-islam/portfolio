import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { clearSettingsMemo, encrypt, getSettingStrict } from "./settings";

/**
 * Two-factor sign-in for the admin (authenticator app, RFC 6238 TOTP — Google Authenticator, Microsoft
 * Authenticator, 1Password, Authy…), plus 10 one-time recovery codes.
 *
 * Stored in settings (auth.* keys are never restored from a backup file and never shown in Settings):
 *  - auth.totpSecret     the active secret (encrypted)
 *  - auth.totpPending    a secret being set up, with its creation time (encrypted; unused until confirmed)
 *  - auth.totpLastStep   the last accepted 30-second step, so a code can't be used twice
 *  - auth.recoveryCodes  SHA-256 hashes of the unused recovery codes (encrypted JSON)
 *  - auth.totpEnabledAt  when 2FA was turned on
 *
 * Escape hatch: ADMIN_2FA_OFF=1 in the host's environment skips the second step (for when the phone AND the
 * recovery codes are lost). Only someone who controls the hosting can set it.
 */

const SECRET_KEY = "auth.totpSecret";
const PENDING_KEY = "auth.totpPending";
const LAST_STEP_KEY = "auth.totpLastStep";
const RECOVERY_KEY = "auth.recoveryCodes";
const ENABLED_AT_KEY = "auth.totpEnabledAt";

const STEP_SEC = 30;
const DIGITS = 6;
const PENDING_TTL_MS = 15 * 60_000;
const RECOVERY_COUNT = 10;
const ISSUER = "sakebul.com";

/* ───────── base32 (RFC 4648, no padding) ───────── */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buf: Buffer) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(s: string) {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/* ───────── TOTP ───────── */

function hotp(secret: Buffer, counter: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** DIGITS).padStart(DIGITS, "0");
}

const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SEC);

/** The time step a code belongs to (±1 step = ±30 s of clock drift), or null. Constant-time comparison. */
export function matchTotp(secretB32: string, code: string, now = Date.now()): number | null {
  const digits = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const secret = base32Decode(secretB32);
  if (secret.length < 10) return null;
  const step = stepAt(now);
  let found: number | null = null;
  for (const s of [step - 1, step, step + 1]) {
    if (timingSafeEqual(Buffer.from(hotp(secret, s)), Buffer.from(digits))) found = s;
  }
  return found;
}

/** For tests: the current code for a secret. */
export function totpNow(secretB32: string, now = Date.now()) {
  return hotp(base32Decode(secretB32), stepAt(now));
}

/* ───────── storage ───────── */

async function put(key: string, value: string, encrypted: boolean) {
  if (!db) throw new Error("Database not connected.");
  const v = encrypted ? encrypt(value) : value;
  await db
    .insert(schema.settings)
    .values({ key, value: v, encrypted, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: v, encrypted, updatedAt: new Date() } });
  clearSettingsMemo();
}

async function read(key: string): Promise<string> {
  const r = await getSettingStrict(key);
  if (!r.ok) throw new Error("Two-factor settings can't be read right now — try again in a minute.");
  return r.value;
}

const hashCode = (c: string) => createHash("sha256").update(`recovery:${c.toLowerCase().replace(/[^a-z0-9]/g, "")}`).digest("hex");

function newRecoveryCodes() {
  // 10 codes like "k7m2-9xqp": 8 characters from an unambiguous alphabet (~41 bits each).
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: RECOVERY_COUNT }, () => {
    const bytes = randomBytes(8);
    const s = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

/* ───────── status ───────── */

export const twoFactorBypassed = () => process.env.ADMIN_2FA_OFF === "1";

export type TwoFactorStatus = { enabled: boolean; enabledAt: string | null; recoveryLeft: number; bypassed: boolean };

/** Throws when the database can't be read (callers must fail closed). */
export async function twoFactorStatus(): Promise<TwoFactorStatus> {
  const [secret, enabledAt, recovery] = await Promise.all([read(SECRET_KEY), read(ENABLED_AT_KEY), read(RECOVERY_KEY)]);
  let left = 0;
  try {
    left = recovery ? (JSON.parse(recovery) as string[]).length : 0;
  } catch {
    left = 0;
  }
  return { enabled: Boolean(secret), enabledAt: enabledAt || null, recoveryLeft: left, bypassed: twoFactorBypassed() };
}

/** Whether sign-in needs the second step. Fails closed: a database error counts as "required". */
export async function twoFactorRequired(): Promise<boolean> {
  if (twoFactorBypassed()) return false;
  try {
    return Boolean(await read(SECRET_KEY));
  } catch {
    return true;
  }
}

/* ───────── setup ───────── */

/** Creates a new secret (not active yet) and returns what the authenticator app needs. */
export async function startTwoFactorSetup() {
  const secret = base32Encode(randomBytes(20));
  await put(PENDING_KEY, JSON.stringify({ secret, at: Date.now() }), true);
  const url = `otpauth://totp/${encodeURIComponent(`${ISSUER}:admin`)}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SEC}`;
  const qrSvg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b0b0b", light: "#ffffff" } });
  return { secret: secret.replace(/(.{4})/g, "$1 ").trim(), qrSvg };
}

/** Confirms setup with a code from the app; turns 2FA on and returns 10 fresh recovery codes (shown once). */
export async function confirmTwoFactorSetup(code: string): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false; error: string }> {
  const raw = await read(PENDING_KEY);
  let pending: { secret?: string; at?: number } = {};
  try {
    pending = raw ? JSON.parse(raw) : {};
  } catch {
    pending = {};
  }
  if (!pending.secret || !pending.at || Date.now() - pending.at > PENDING_TTL_MS) return { ok: false, error: "The setup expired — start again." };
  const step = matchTotp(pending.secret, code);
  if (step === null) return { ok: false, error: "That code isn't right. Check the time on your phone and try the newest code." };

  const codes = newRecoveryCodes();
  await put(SECRET_KEY, pending.secret, true);
  await put(LAST_STEP_KEY, String(step), false);
  await put(RECOVERY_KEY, JSON.stringify(codes.map(hashCode)), true);
  await put(ENABLED_AT_KEY, new Date().toISOString(), false);
  await put(PENDING_KEY, "", false);
  return { ok: true, recoveryCodes: codes };
}

/* ───────── verification ───────── */

/**
 * Checks a sign-in code: a 6-digit authenticator code (each one works once) or an unused recovery code
 * (removed when used). Returns how it matched, or null.
 */
export async function verifySecondFactor(input: string): Promise<"totp" | "recovery" | null> {
  const code = input.trim();
  if (!code || code.length > 20) return null;
  const secret = await read(SECRET_KEY);
  if (!secret) return null;

  if (/^\d[\d\s]{5,7}$/.test(code)) {
    const step = matchTotp(secret, code);
    if (step === null) return null;
    // One atomic statement: only advances when this step is newer than the last one used, so two requests
    // racing with the same code can't both pass (replay guard).
    if (!db) return null;
    const res = await db.execute(sql`
      insert into ${schema.settings} (key, value, encrypted, updated_at)
      values (${LAST_STEP_KEY}, ${String(step)}, false, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()
      where coalesce(nullif(${schema.settings.value}, ''), '-1')::bigint < ${step}
      returning key`);
    return res.rows.length ? "totp" : null;
  }

  // Recovery codes: compare-and-swap on the stored (encrypted) value, so a code can be spent only once
  // even when two requests race.
  if (!db) return null;
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, RECOVERY_KEY))
    .limit(1);
  if (!row?.value) return null;
  const raw = await read(RECOVERY_KEY);
  let hashes: string[] = [];
  try {
    hashes = raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    hashes = [];
  }
  const h = Buffer.from(hashCode(code));
  const i = hashes.findIndex((x) => x.length === h.length && timingSafeEqual(Buffer.from(x), h));
  if (i < 0) return null;
  hashes.splice(i, 1);
  const next = encrypt(JSON.stringify(hashes));
  const res = await db.execute(sql`
    update ${schema.settings} set value = ${next}, updated_at = now()
    where key = ${RECOVERY_KEY} and value = ${row.value}
    returning key`);
  clearSettingsMemo();
  return res.rows.length ? "recovery" : null;
}

/** New set of recovery codes (the old ones stop working). Needs a valid code first. */
export async function regenerateRecoveryCodes(): Promise<string[]> {
  const codes = newRecoveryCodes();
  await put(RECOVERY_KEY, JSON.stringify(codes.map(hashCode)), true);
  return codes;
}

/** Turns 2FA off and forgets the secret and recovery codes. */
export async function disableTwoFactor() {
  for (const k of [SECRET_KEY, PENDING_KEY, RECOVERY_KEY, ENABLED_AT_KEY, LAST_STEP_KEY]) await put(k, "", false);
}
