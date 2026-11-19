/**
 * Local clock for the auto-blog while you run `npm run dev`.
 *
 * On Netlify the schedule is driven by netlify/functions/autoblog-cron.mts (every 5 minutes).
 * Locally there's no Netlify, so this pokes the same /api/cron/autoblog endpoint every minute —
 * the times you set in Admin → Auto-blog then work on your computer too.
 * Both clocks share the database; a unique key per day + row locks prevent double posts.
 *
 * Turn it off with AUTOBLOG_DEV_CLOCK=off in .env.local.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "development") return;
  if (process.env.AUTOBLOG_DEV_CLOCK === "off" || !process.env.ADMIN_SECRET) return;

  const g = globalThis as typeof globalThis & { __autoblogClock?: ReturnType<typeof setInterval> };
  if (g.__autoblogClock) return; // survive hot reloads without starting a second clock

  const { createHmac } = await import("node:crypto");
  const key = createHmac("sha256", process.env.ADMIN_SECRET).update("autoblog-cron").digest("hex");
  const url = `http://localhost:${process.env.PORT || 3000}/api/cron/autoblog`;
  let busy = false;

  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      for (let i = 0; i < 6; i++) {
        const res = await fetch(url, { method: "POST", headers: { "x-cron-key": key } });
        const out = (await res.json().catch(() => null)) as { more?: boolean; stage?: string; idle?: string } | null;
        if (out?.stage) console.log(`[autoblog dev clock] ${out.stage}`);
        if (!out?.more) break;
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
