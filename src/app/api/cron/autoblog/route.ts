import { createHmac, timingSafeEqual } from "node:crypto";
import { tick } from "@/lib/autoblog/pipeline";

/**
 * Called by the Netlify scheduled function (netlify/functions/autoblog-cron.mts) every 5 minutes.
 * Auth: header `x-cron-key` = HMAC-SHA256(ADMIN_SECRET, "autoblog-cron") — no extra env var needed.
 * Each call advances the auto-blog by at most one stage, so it always finishes quickly.
 */
export async function POST(req: Request) {
  const secret = process.env.ADMIN_SECRET;
  const given = req.headers.get("x-cron-key") ?? "";
  const expected = secret ? createHmac("sha256", secret).update("autoblog-cron").digest("hex") : "";
  if (!expected || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return Response.json(await tick(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[autoblog] tick failed", err);
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
