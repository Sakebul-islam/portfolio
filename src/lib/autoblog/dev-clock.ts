import { createHmac } from "node:crypto";

/**
 * Local clock for the auto-blog while you run `npm run dev` (Node.js only — loaded from src/instrumentation.ts).
 *
 * On Netlify the schedule is driven by netlify/functions/autoblog-cron.mts (every 5 minutes).
 * Locally there's no Netlify, so this pokes the same /api/cron/autoblog endpoint every minute.
 * Both clocks share the database; a unique key per day + row locks prevent double posts.
 *
 * Turn it off with AUTOBLOG_DEV_CLOCK=off in .env.local.
 */
export function startDevClock() {
  if (process.env.NODE_ENV !== "development" || process.env.AUTOBLOG_DEV_CLOCK === "off" || !process.env.ADMIN_SECRET) return;

  const g = globalThis as typeof globalThis & { __autoblogClock?: ReturnType<typeof setInterval> };
  if (g.__autoblogClock) return; // survive hot reloads without starting a second clock

  const key = createHmac("sha256", process.env.ADMIN_SECRET).update("autoblog-cron").digest("hex");
  const url = `http://localhost:${process.env.PORT || 3000}/api/cron/autoblog`;
  const base = `http://localhost:${process.env.PORT || 3000}`;
  const maintenanceKey = createHmac("sha256", process.env.ADMIN_SECRET).update("maintenance-cron").digest("hex");
  let busy = false;
  let ticks = 0;

  const ping = async (path: string) => {
    const t = Date.now();
    try {
      const res = await fetch(base + path, { headers: { "user-agent": "sakebul-uptime-monitor" } });
      await res.arrayBuffer();
      return { target: path, ok: res.ok, status: res.status, ms: Date.now() - t };
    } catch {
      return { target: path, ok: false, status: 0, ms: Date.now() - t };
    }
  };

  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      for (let i = 0; i < 6; i++) {
        const res = await fetch(url, { method: "POST", headers: { "x-cron-key": key } });
        const out = (await res.json().catch(() => null)) as { more?: boolean; stage?: string } | null;
        if (out?.stage) console.log(`[autoblog dev clock] ${out.stage}`);
        if (!out?.more) break;
      }
      // Background jobs every 5 minutes (same as production).
      // Uptime pings are NOT sent locally: the database is shared with the live site, and local
      // checks would mix with production's in Admin → Monitor. Set AUTOBLOG_DEV_PINGS=on to include them.
      if (ticks++ % 5 === 0) {
        const pings = process.env.AUTOBLOG_DEV_PINGS === "on" ? [await ping("/"), await ping("/blog")] : [];
        await fetch(`${base}/api/cron/maintenance`, {
          method: "POST",
          headers: { "x-cron-key": maintenanceKey, "content-type": "application/json" },
          body: JSON.stringify({ pings }),
        });
      }
    } catch {
      /* server still starting — try again next minute */
    } finally {
      busy = false;
    }
  };

  g.__autoblogClock = setInterval(tick, 60_000);
  setTimeout(tick, 10_000);
  console.log("[autoblog dev clock] checking the schedule every minute (set AUTOBLOG_DEV_CLOCK=off to disable)");
}
