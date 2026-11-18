import "server-only";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";

/* ───────── client identity ───────── */

/** Best-effort client IP (Vercel/Netlify/most proxies set x-forwarded-for; first entry is the client). */
export async function clientInfo() {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    h.get("cf-connecting-ip")?.trim() ||
    "local";
  return { ip: ip.slice(0, 64), userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}

/** Same, for Route Handlers that already have the Request. */
export function ipFromRequest(req: Request) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "local").slice(0, 64);
}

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

/**
 * Fixed-window counter stored in Postgres, so limits hold across restarts and serverless instances.
 * One atomic upsert per call.
 */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<Limit> {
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
    return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfterSec };
  } catch (err) {
    console.warn("[rate-limit] DB unavailable, using memory", (err as Error).message);
    return memoryHit(key, limit, windowSec * 1000);
  }
}

/** Clears a counter (e.g. after a successful login). */
export async function resetLimit(key: string) {
  memory.delete(key);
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
