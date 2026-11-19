import { createHmac, timingSafeEqual } from "node:crypto";
import { runMaintenance } from "@/lib/maintenance";
import type { Ping } from "@/lib/features/monitor";

/**
 * Background jobs (uptime log, scheduled posts, newsletter, follow-up reminders, weekly backup, cleanup).
 * Called by netlify/functions/autoblog-cron.mts and the local dev clock.
 * Auth: header `x-cron-key` = HMAC-SHA256(ADMIN_SECRET, "maintenance-cron").
 */
export async function POST(req: Request) {
  const secret = process.env.ADMIN_SECRET;
  const given = req.headers.get("x-cron-key") ?? "";
  const expected = secret ? createHmac("sha256", secret).update("maintenance-cron").digest("hex") : "";
  if (!expected || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  let pings: Ping[] = [];
  try {
    const body = (await req.json()) as { pings?: Ping[] };
    pings = (body.pings ?? [])
      .slice(0, 5)
      .map((p) => ({ target: String(p.target).slice(0, 100), ok: Boolean(p.ok), status: Number(p.status) || 0, ms: Math.max(0, Math.round(Number(p.ms) || 0)) }));
  } catch {
    /* no body */
  }
  const report = await runMaintenance({ pings });
  return Response.json({ ok: true, report }, { headers: { "Cache-Control": "no-store" } });
}
