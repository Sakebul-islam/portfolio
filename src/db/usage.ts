import { neon } from "@neondatabase/serverless";

/**
 * Database transfer meter.
 *
 * Neon's free plan allows 5 GB of network transfer (data sent from the database to the site) a month; past
 * that, every query is refused until the month resets. Every query goes over HTTP (neon-http), so the size
 * of each response is the transfer. This counts those bytes in memory and adds them to a per-month counter
 * row (`usage.db.<YYYY-MM>` in `settings`) in small batches — one tiny extra write per ~64 KB or per minute,
 * whichever comes first. A server that is shut down before its next flush loses its last few KB, so the
 * figure is a close estimate, not an invoice.
 */
export const USAGE_KEY_PREFIX = "usage.db.";
export const monthKey = (d = new Date()) => `${USAGE_KEY_PREFIX}${d.toISOString().slice(0, 7)}`;

const FLUSH_BYTES = 64 * 1024;
const FLUSH_MS = 60_000;

let pending = 0;
let lastFlush = Date.now();
let flushing = false;
let writer: ReturnType<typeof neon> | null = null;

async function flush(url: string) {
  if (flushing || pending <= 0) return;
  flushing = true;
  const bytes = pending;
  pending = 0;
  lastFlush = Date.now();
  try {
    writer ??= neon(url);
    const key = monthKey();
    await writer`
      insert into settings (key, value, encrypted, updated_at)
      values (${key}, ${String(bytes)}, false, now())
      on conflict (key) do update
        set value = (coalesce(nullif(settings.value, ''), '0')::bigint + ${bytes})::text, updated_at = now()`;
  } catch {
    pending += bytes; // keep it for the next try (e.g. while the database is unavailable)
  } finally {
    flushing = false;
  }
}

/** Records one database response's size; flushes the running total now and then (never blocks the query). */
export function recordTransfer(url: string, bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  pending += bytes;
  if (!flushing && (pending >= FLUSH_BYTES || Date.now() - lastFlush >= FLUSH_MS)) void flush(url);
}

/** A fetch for the Neon driver that measures each response body (on a copy, so the query isn't slowed). */
export function meteredFetch(url: string): typeof fetch {
  return async (input, init) => {
    const res = await fetch(input, init);
    const len = Number(res.headers.get("content-length"));
    if (len > 0) recordTransfer(url, len);
    else
      res
        .clone()
        .arrayBuffer()
        .then((b) => recordTransfer(url, b.byteLength))
        .catch(() => {});
    return res;
  };
}
