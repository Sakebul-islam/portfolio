import { cronKeyValid } from "@/lib/security";
import { tick } from "@/lib/autoblog/pipeline";

/**
 * Called by the Netlify scheduled function (netlify/functions/autoblog-cron.mts) every 5 minutes.
 * Auth: header `x-cron-key` = HMAC-SHA256(ADMIN_SECRET, "autoblog-cron") — no extra env var needed.
 * Each call advances the auto-blog by at most one stage, so it always finishes quickly.
 */
export async function POST(req: Request) {
  if (!cronKeyValid(req, "autoblog-cron")) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return Response.json(await tick(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[autoblog] tick failed", err);
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
