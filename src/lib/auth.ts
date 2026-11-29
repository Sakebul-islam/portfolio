import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { clearSettingsMemo, encrypt, getSetting, getSettingStrict } from "./settings";

/**
 * Single-admin auth.
 *
 * Password (first match wins):
 *   1. Set in Admin → Settings → Security  — stored as a bcrypt hash (cost 12), itself AES-256-GCM encrypted in the DB
 *   2. ADMIN_PASSWORD_HASH env              — scrypt hash from `npm run admin:hash`
 *   3. ADMIN_PASSWORD env                   — plain password (initial setup)
 *
 * Sessions: HMAC-signed cookie (ADMIN_SECRET) that carries a "session epoch". Changing the password bumps the
 * epoch, which signs out every other device immediately. Changing ADMIN_SECRET also signs everyone out.
 */
const COOKIE = "admin_session";
const COOKIE_PATH = "/admin"; // never sent to the public site or APIs
const MAX_AGE = 60 * 60 * 12; // 12 hours
const REMEMBER_AGE = 60 * 60 * 24 * 30; // "Remember me": 30 days (still ended by sign-out everywhere or a password change)
const BCRYPT_COST = 12;

const HASH_KEY = "auth.passwordHash";
const EPOCH_KEY = "auth.sessionEpoch";
const CHANGED_KEY = "auth.passwordChangedAt";

const secret = () => process.env.ADMIN_SECRET ?? "";

async function adminHash() {
  return (await getSetting(HASH_KEY)) || "";
}
/** Current session epoch, read fresh from the database; null if it can't be read (→ nobody is signed in). */
async function sessionEpoch(): Promise<string | null> {
  const e = await getSettingStrict(EPOCH_KEY);
  return e.ok ? e.value || "0" : null;
}

export async function authConfigured() {
  if (secret().length < 32) return false;
  return Boolean(process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD || (await adminHash()));
}

/** What's missing from the admin login setup (names only — never values). */
export async function authSetupProblems() {
  const problems: string[] = [];
  if (!process.env.ADMIN_PASSWORD_HASH && !process.env.ADMIN_PASSWORD && !(await adminHash().catch(() => "")))
    problems.push("ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) is not set.");
  if (!secret()) problems.push("ADMIN_SECRET is not set.");
  else if (secret().length < 32) problems.push(`ADMIN_SECRET is too short (${secret().length} characters — needs at least 32).`);
  return problems;
}

function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function safeEqual(a: string | Buffer, b: string | Buffer) {
  const x = Buffer.isBuffer(a) ? a : Buffer.from(a);
  const y = Buffer.isBuffer(b) ? b : Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Legacy env hash format (npm run admin:hash): scrypt$<salt b64url>$<key b64url> */
export function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

/** bcrypt only uses the first 72 bytes — longer passwords are rejected rather than silently truncated. */
export const MAX_PASSWORD_BYTES = 72;

export async function passwordMatches(input: string) {
  if (!input || Buffer.byteLength(input) > MAX_PASSWORD_BYTES * 3) return false;

  // Fail closed: if the saved password exists but can't be read (database error, or the encryption key
  // changed), refuse — never fall back to the older .env password.
  const saved = await getSettingStrict(HASH_KEY);
  if (!saved.ok) return false;
  const stored = saved.value;
  if (stored) {
    if (Buffer.byteLength(input) > MAX_PASSWORD_BYTES) return false;
    return bcrypt.compare(input, stored); // constant-time inside bcryptjs
  }

  const hash = process.env.ADMIN_PASSWORD_HASH;
  if (hash) {
    const [algo, salt, key] = hash.split("$");
    if (algo !== "scrypt" || !salt || !key) return false;
    const derived = scryptSync(input, Buffer.from(salt, "base64url"), 64, { N: 16384, r: 8, p: 1 });
    return safeEqual(derived, Buffer.from(key, "base64url"));
  }
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  // Compare HMACs so length differences don't leak through timing.
  return safeEqual(sign(`pw:${input}`), sign(`pw:${expected}`));
}

/** Where the active password comes from (for the Security tab). */
export async function passwordInfo() {
  const [stored, changedAt] = await Promise.all([adminHash(), getSetting(CHANGED_KEY)]);
  return {
    source: stored ? ("admin" as const) : process.env.ADMIN_PASSWORD_HASH ? ("env-hash" as const) : ("env" as const),
    changedAt: changedAt || null,
  };
}

async function putSetting(key: string, value: string, encrypted = false) {
  if (!db) throw new Error("Database not connected.");
  const v = encrypted ? encrypt(value) : value;
  await db
    .insert(schema.settings)
    .values({ key, value: v, encrypted, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: v, encrypted, updatedAt: new Date() } });
}

/**
 * Saves a new admin password (bcrypt, cost 12 → encrypted at rest), signs out every other session,
 * and keeps the current one signed in.
 */
export async function setAdminPassword(newPassword: string) {
  const hash = await bcrypt.hash(newPassword, BCRYPT_COST);
  await putSetting(HASH_KEY, hash, true);
  await putSetting(EPOCH_KEY, randomBytes(9).toString("base64url"));
  await putSetting(CHANGED_KEY, new Date().toISOString());
  clearSettingsMemo();
  await createSession(); // re-issue this browser's cookie with the new epoch
}

/** Cookie value: v2.<session id>.<issued ms>.<expires ms>.<epoch>.<HMAC> */
/** The admin's sign-in email (a username for password managers): ADMIN_EMAIL, else the profile email. */
export async function adminEmail() {
  return (process.env.ADMIN_EMAIL || (await getSetting("profile.email")) || "").trim().toLowerCase();
}

export async function emailMatches(input: string) {
  const expected = await adminEmail();
  const given = input.trim().toLowerCase();
  if (!expected) return true; // no email configured → password only (never lock the admin out)
  return safeEqual(sign(`em:${given}`), sign(`em:${expected}`));
}

export async function createSession(remember = false) {
  const epoch = await sessionEpoch();
  if (epoch === null) throw new Error("Sign-in is unavailable right now — please try again in a minute.");
  const now = Date.now();
  const age = remember ? REMEMBER_AGE : MAX_AGE;
  const payload = `v2.${randomBytes(12).toString("base64url")}.${now}.${now + age * 1000}.${epoch}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: COOKIE_PATH,
    maxAge: age,
    priority: "high",
  });
}

/* ───────── two-factor: the step between the password and the session ───────── */

const PENDING_2FA_COOKIE = "admin_2fa";
const PENDING_2FA_SEC = 5 * 60;
/** Site-wide path: the sign-in form can live at a secret address outside /admin (ADMIN_LOGIN_PATH). */
const SIGNIN_COOKIE_PATH = "/";

/**
 * After a correct password when 2FA is on: a short-lived signed cookie that says "password OK, waiting for
 * the code". It is bound to the session epoch, so changing the password or signing out everywhere voids it.
 */
export async function startPendingTwoFactor(remember = false) {
  const epoch = await sessionEpoch();
  if (epoch === null) throw new Error("Sign-in is unavailable right now — please try again in a minute.");
  const payload = `p2.${randomBytes(12).toString("base64url")}.${Date.now() + PENDING_2FA_SEC * 1000}.${epoch}.${remember ? 1 : 0}`;
  (await cookies()).set(PENDING_2FA_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: SIGNIN_COOKIE_PATH,
    maxAge: PENDING_2FA_SEC,
  });
}

/** The waiting sign-in, if its cookie is genuine, unexpired and still for the current epoch. */
export async function pendingTwoFactor(): Promise<{ remember: boolean } | null> {
  const raw = (await cookies()).get(PENDING_2FA_COOKIE)?.value;
  if (!raw || raw.length > 200) return null;
  const i = raw.lastIndexOf(".");
  if (i < 0) return null;
  const payload = raw.slice(0, i);
  if (!safeEqual(raw.slice(i + 1), sign(payload))) return null;
  const [version, , expires, epoch, remember] = payload.split(".");
  if (version !== "p2" || !(Number(expires) > Date.now())) return null;
  const current = await sessionEpoch();
  if (current === null || !safeEqual(epoch ?? "", current)) return null;
  return { remember: remember === "1" };
}

export async function clearPendingTwoFactor() {
  (await cookies()).set(PENDING_2FA_COOKIE, "", { path: SIGNIN_COOKIE_PATH, maxAge: 0, httpOnly: true, sameSite: "strict" });
}

export async function destroySession() {
  (await cookies()).set(COOKIE, "", { path: COOKIE_PATH, maxAge: 0, httpOnly: true, sameSite: "strict" });
}

/**
 * Sign out everywhere: a new session epoch makes every existing admin cookie invalid at once, so a copied
 * or stolen cookie stops working the moment the admin signs out (not 12 hours later).
 */
export async function endAllSessions() {
  await putSetting(EPOCH_KEY, randomBytes(9).toString("base64url"));
  clearSettingsMemo();
}

export async function isAdmin() {
  // A session check is always request-time (cookies, the clock, the current epoch) — say so up front, so
  // pages that call requireAdmin() first never hit Next's "Date.now() while prerendering" error.
  await connection();
  if (!(await authConfigured())) return false;
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw || raw.length > 300) return false;
  const i = raw.lastIndexOf(".");
  if (i < 0) return false;
  const payload = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  if (!safeEqual(sig, sign(payload))) return false;
  const [version, , issued, expires, epoch] = payload.split(".");
  if (version !== "v2") return false; // older cookie formats are no longer accepted
  const now = Date.now();
  if (!(Number(issued) <= now + 60_000 && Number(expires) > now && Number(expires) - Number(issued) <= REMEMBER_AGE * 1000 + 60_000)) return false;
  const current = await sessionEpoch();
  return current !== null && safeEqual(epoch ?? "", current); // signed out everywhere / password changed → invalid
}

/**
 * Use at the top of every admin page and Server Action.
 * Strangers get a plain 404 (never a redirect to the login page) so the admin area stays invisible.
 */
export async function requireAdmin() {
  if (!(await isAdmin())) notFound();
}
