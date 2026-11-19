import { createHmac } from "node:crypto";

/**
 * Netlify Scheduled Function — the clock for the auto-blog.
 *
 * Runs every 5 minutes on the live site and pokes /api/cron/autoblog, which decides (from the times
 * set in Admin → Auto-blog) whether to start research, keep writing, or publish. So the schedule
 * is fully controlled from the admin — this file never needs to change.
 *
 * Each poke does one short stage; we keep poking while there's more to do (max ~24 s here).
 */
export default async function autoblogCron() {
  const site = process.env.URL; // set by Netlify (your primary domain)
  const secret = process.env.ADMIN_SECRET;
  if (!site || !secret) return new Response("Missing URL or ADMIN_SECRET", { status: 500 });
  const key = createHmac("sha256", secret).update("autoblog-cron").digest("hex");
  const started = Date.now();
  let calls = 0;
  let last: unknown = null;
  while (Date.now() - started < 24_000 && calls < 6) {
    calls++;
    try {
      const res = await fetch(`${site}/api/cron/autoblog`, { method: "POST", headers: { "x-cron-key": key }, signal: AbortSignal.timeout(26_000 - (Date.now() - started)) });
      last = await res.json().catch(() => null);
      if (!res.ok || !(last as { more?: boolean })?.more) break;
    } catch (err) {
      last = String(err);
      break; // the next tick (5 min later) continues from where this stopped
    }
  }
  console.log("[autoblog-cron]", calls, "call(s)", JSON.stringify(last));
  return new Response("ok");
}

// Every 5 minutes (UTC). The actual research/publish times are set in the admin.
export const config = { schedule: "*/5 * * * *" };
