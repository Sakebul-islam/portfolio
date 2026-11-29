import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";

/* ───────── client identity ───────── */

type HeaderBag = { get(name: string): string | null };

/** Full 8-group form of an IPv6 address ("2001:db8::1" → ["2001","db8","0",…,"1"]). */
function ipv6Groups(ip: string): string[] {
  let s = ip.toLowerCase();
  const v4 = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/); // embedded IPv4 tail, e.g. "64:ff9b::1.2.3.4"
  if (v4) {
    const p = v4[1].split(".").map(Number);
    s = `${s.slice(0, -v4[1].length)}${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const [head, tail] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined && tail ? tail.split(":") : [];
  const fill = tail !== undefined ? Array(Math.max(0, 8 - h.length - t.length)).fill("0") : [];
  return [...h, ...fill, ...t].map((g) => g.replace(/^0+(?=.)/, "") || "0");
}

/**
 * Normalised client IP for rate limits and logs. IPv4 as-is; IPv4-mapped IPv6 → IPv4; other IPv6 → its /64
 * network, because one home or server usually controls a whole /64 and could otherwise rotate addresses
 * to dodge per-IP limits. Anything that isn't a valid IP becomes "unknown".
 */
export function normalizeIp(raw: string): string {
  let ip = raw.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) ip = mapped[1];
  const v = isIP(ip);
  if (v === 4) return ip;
  if (v === 6) return `${ipv6Groups(ip).slice(0, 4).join(":")}::/64`;
  return "unknown";
}

/**
 * The visitor's IP. On Netlify, `x-nf-client-connection-ip` is set from the actual connection, so visitors
 * can't fake it. Elsewhere (local dev, other hosts) only the LAST x-forwarded-for entry is used — it's the one
 * the nearest proxy added; earlier entries are whatever the client sent. (Headers like x-real-ip or
 * cf-connecting-ip are never trusted: on Netlify a client can set them freely.)
 */
export function ipFromHeaders(h: HeaderBag): string {
  const raw = h.get("x-nf-client-connection-ip")?.trim() || h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).at(-1);
  return raw ? normalizeIp(raw) : "local";
}

/** Client IP + user agent, for Server Actions / Server Components. */
export async function clientInfo() {
  const h = await headers();
  return { ip: ipFromHeaders(h), userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}

/** Same, for Route Handlers that already have the Request. */
export function ipFromRequest(req: Request) {
  return ipFromHeaders(req.headers);
}

/* ───────── scheduler (cron) requests ───────── */

/**
 * Scheduler calls carry `x-cron-key` = HMAC-SHA256(ADMIN_SECRET, purpose). Compared as fixed-length SHA-256
 * digests (constant time, no length leak, never throws on odd input). Refused when ADMIN_SECRET is missing
 * or shorter than 32 characters.
 */
export function cronKeyValid(req: Request, purpose: string) {
  const secret = process.env.ADMIN_SECRET ?? "";
  if (secret.length < 32) return false;
  const expected = createHmac("sha256", secret).update(purpose).digest("hex");
  const given = (req.headers.get("x-cron-key") ?? "").slice(0, 256);
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/* ───────── request guards for public JSON endpoints ───────── */

/**
 * True when another website is making a visitor's browser call us (Sec-Fetch-Site / Origin). Non-browser
 * clients send neither header — they're handled by rate limits.
 */
export function isCrossSite(req: Request) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  if (origin === "null") return true; // sandboxed iframes, file:// pages
  try {
    const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host).split(",")[0].trim().toLowerCase();
    return new URL(origin).host.toLowerCase() !== host;
  } catch {
    return true;
  }
}

export type JsonBody = { ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string };

/**
 * Reads the body of a browser-facing JSON POST endpoint safely:
 *  - refuses calls made from other websites (cross-site), and anything that isn't `application/json` —
 *    a JSON content type forces a CORS preflight, which this site never approves;
 *  - stops reading past `maxBytes` (default 16 KB), so huge bodies can't tie up the server;
 *  - only accepts a JSON object (not null, an array or a bare value).
 */
export async function readJsonBody(req: Request, maxBytes = 16_384): Promise<JsonBody> {
  if (isCrossSite(req)) return { ok: false, status: 403, error: "Forbidden." };
  // Exact MIME type (not a substring), so "text/plain; x=application/json" — a CORS "simple" request — is refused.
  if ((req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() !== "application/json") return { ok: false, status: 415, error: "Please send JSON." };
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return { ok: false, status: 413, error: "That's too much text." };
  let text = "";
  const reader = req.body?.getReader();
  if (reader) {
    const decoder = new TextDecoder();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: "That's too much text." };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, error: "Bad request." };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, status: 400, error: "Bad request." };
  return { ok: true, data: data as Record<string, unknown> };
}

/** Control characters, zero-width / invisible characters and bidirectional overrides (used to disguise text). */
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F­​‌‎‏‪-‮⁠-⁤⁦-⁩﻿]/g;

/**
 * Cleans visitor text: strings only (anything else becomes ""), Unicode-normalised, invisible and control
 * characters removed, whitespace tidied, trimmed and cut to `max` characters. `multiline` keeps line breaks.
 */
export function cleanText(v: unknown, max: number, { multiline = false } = {}): string {
  if (typeof v !== "string") return "";
  let s = v.normalize("NFC").replace(INVISIBLE, "");
  s = multiline
    ? s.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/[  ]+\n/g, "\n").replace(/\n{3,}/g, "\n\n")
    : s.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
}

export const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i;

/* ───────── rate limiting ───────── */

export type Limit = { ok: boolean; remaining: number; retryAfterSec: number };

// Fallback when the DB is unavailable (per server instance).
const memory = new Map<string, { count: number; resetAt: number }>();
function memoryHit(key: string, limit: number, windowMs: number): Limit {
  const now = Date.now();
  let e = memory.get(key);
  if (!e || e.resetAt <= now) e = { count: 0, resetAt: now + windowMs };
  e.count++;
  memory.set(key, e);
  if (memory.size > 10_000) memory.clear();
  return { ok: e.count <= limit, remaining: Math.max(0, limit - e.count), retryAfterSec: Math.ceil((e.resetAt - now) / 1000) };
}

/** Keys are stored hashed ("ask:3f9c…") — the table never holds raw IPs or email addresses. */
function storedKey(key: string) {
  const i = key.indexOf(":");
  const prefix = (i > 0 ? key.slice(0, i) : "key").slice(0, 24);
  return `${prefix}:${createHash("sha256").update(key).digest("hex").slice(0, 40)}`;
}

/**
 * Fixed-window counter stored in Postgres, so limits hold across restarts and serverless instances.
 * One atomic upsert per call.
 */
/**
 * Per-instance memo of counters the database already reported as over the limit: repeat calls during the
 * window are refused here without another database write (a flood of refused requests costs nothing).
 */
const overLimit = new Map<string, number>();

export async function rateLimit(rawKey: string, limit: number, windowSec: number): Promise<Limit> {
  const key = storedKey(rawKey);
  const blockedUntil = overLimit.get(key);
  if (blockedUntil && blockedUntil > Date.now()) return { ok: false, remaining: 0, retryAfterSec: Math.ceil((blockedUntil - Date.now()) / 1000) };
  if (!db) return memoryHit(key, limit, windowSec * 1000);
  try {
    const res = await db.execute<{ count: number; reset_at: string }>(sql`
      insert into ${schema.rateLimits} (key, count, reset_at)
      values (${key}, 1, now() + make_interval(secs => ${windowSec}))
      on conflict (key) do update set
        count    = case when ${schema.rateLimits.resetAt} <= now() then 1 else ${schema.rateLimits.count} + 1 end,
        reset_at = case when ${schema.rateLimits.resetAt} <= now() then now() + make_interval(secs => ${windowSec}) else ${schema.rateLimits.resetAt} end
      returning count, reset_at`);
    const row = res.rows[0];
    const count = Number(row.count);
    const retryAfterSec = Math.max(1, Math.ceil((new Date(row.reset_at).getTime() - Date.now()) / 1000));
    if (count > limit) {
      overLimit.set(key, Date.now() + retryAfterSec * 1000);
      if (overLimit.size > 10_000) overLimit.clear();
    }
    return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSec };
  } catch (err) {
    console.warn("[rate-limit] DB unavailable, using memory", (err as Error).message);
    return memoryHit(key, limit, windowSec * 1000);
  }
}

/**
 * A visitor's own limit first, then the site-wide one. The shared counter only counts requests that got
 * past the visitor's limit, so one client can't use up everyone's daily allowance by spamming refused calls.
 * Returns the limit that was hit (and which), or null when the request may go ahead.
 */
export async function checkLimits(own: [key: string, limit: number, windowSec: number], shared: [key: string, limit: number, windowSec: number]) {
  const mine = await rateLimit(...own);
  if (!mine.ok) return { which: "own" as const, ...mine };
  const all = await rateLimit(...shared);
  if (!all.ok) return { which: "shared" as const, ...all };
  return null;
}

/** Clears a counter (e.g. after a successful login). */
export async function resetLimit(rawKey: string) {
  const key = storedKey(rawKey);
  memory.delete(key);
  overLimit.delete(key);
  if (!db) return;
  try {
    await db.delete(schema.rateLimits).where(sql`${schema.rateLimits.key} = ${key}`);
  } catch {}
}

export const waitText = (sec: number) => (sec >= 90 ? `${Math.ceil(sec / 60)} minutes` : `${sec} seconds`);

/* ───────── audit log ───────── */

export async function audit(event: string, ok: boolean, detail = "") {
  try {
    const { ip, userAgent } = await clientInfo();
    if (!db) {
      console.info(`[audit] ${event} ok=${ok} ip=${ip} ${detail}`);
      return;
    }
    await db.insert(schema.auditLog).values({ event, ok, ip, userAgent, detail: detail.slice(0, 300) });
  } catch (err) {
    console.warn("[audit] failed", (err as Error).message);
  }
}

/* ───────── input validation ───────── */

/** Accept only http(s) links or site-relative paths — blocks javascript:, data:, etc. */
export function safeUrl(value: string, field: string): string {
  const v = value.trim();
  if (!v) return "";
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  try {
    const u = new URL(v);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
  } catch {}
  throw new ValidationError(`${field} must be a full http(s):// link or a path starting with /`);
}

export function maxLen(value: string, max: number, field: string) {
  if (value.length > max) throw new ValidationError(`${field} is too long (max ${max.toLocaleString()} characters).`);
  return value;
}

export class ValidationError extends Error {}

/** Small constant delay so failed logins can't be hammered quickly or timed. */
export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
