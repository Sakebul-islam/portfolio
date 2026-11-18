import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/**
 * Single-admin auth.
 *   ADMIN_PASSWORD_HASH — (recommended) scrypt hash from `npm run admin:hash`
 *   ADMIN_PASSWORD      — plain password (used only if no hash is set)
 *   ADMIN_SECRET        — long random string that signs the session cookie.
 *                         Changing it signs out every session immediately.
 */
const COOKIE = "admin_session";
const COOKIE_PATH = "/admin"; // never sent to the public site or APIs
const MAX_AGE = 60 * 60 * 12; // 12 hours

const secret = () => process.env.ADMIN_SECRET ?? "";
export const authConfigured = () =>
  Boolean((process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD) && secret().length >= 32);

/** What's missing from the admin login setup (names only — never values). */
export function authSetupProblems() {
  const problems: string[] = [];
  if (!process.env.ADMIN_PASSWORD_HASH && !process.env.ADMIN_PASSWORD) problems.push("ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) is not set.");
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

/** Hash format: scrypt$<salt b64url>$<key b64url> */
export function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export function passwordMatches(input: string) {
  if (!input || input.length > 200) return false;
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

/** Cookie value: v1.<session id>.<issued ms>.<expires ms>.<HMAC> */
export async function createSession() {
  const now = Date.now();
  const payload = `v1.${randomBytes(12).toString("base64url")}.${now}.${now + MAX_AGE * 1000}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: COOKIE_PATH,
    maxAge: MAX_AGE,
    priority: "high",
  });
}

export async function destroySession() {
  (await cookies()).set(COOKIE, "", { path: COOKIE_PATH, maxAge: 0, httpOnly: true, sameSite: "strict" });
}

export async function isAdmin() {
  if (!authConfigured()) return false;
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw || raw.length > 300) return false;
  const i = raw.lastIndexOf(".");
  if (i < 0) return false;
  const payload = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  const [version, , issued, expires] = payload.split(".");
  if (version !== "v1" || !safeEqual(sig, sign(payload))) return false;
  const now = Date.now();
  return Number(issued) <= now + 60_000 && Number(expires) > now;
}

/** Use at the top of every admin page and Server Action. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}
