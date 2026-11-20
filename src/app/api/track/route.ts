import { after } from "next/server";
import {
  classifySource,
  countryFrom,
  deviceFrom,
  hostsOf,
  isBot,
  isViewId,
  normalizePath,
  recordEngagement,
  recordView,
  referrerHost,
  trackLimitKey,
  utmSource,
  visitorId,
} from "@/lib/features/analytics";
import { checkLimits, ipFromRequest, isCrossSite, rateLimit } from "@/lib/security";
import { getSetting } from "@/lib/settings";

/**
 * Page-view beacon (POST {path, ref?, utm?: {source, medium}}) from src/components/Tracker.tsx.
 * Always answers 204 immediately — the view is stored after the response, and nothing (bots, bad input,
 * rate limits, DB errors) is ever reported back to the client.
 */
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

type Body = { type?: unknown; id?: unknown; path?: unknown; ref?: unknown; utm?: unknown; ms?: unknown; scroll?: unknown };

export async function POST(req: Request) {
  try {
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 500);
    if (isBot(ua)) return done();
    if (isCrossSite(req)) return done(); // beacons only come from our own pages

    const text = await req.text();
    if (!text || text.length > 4096) return done();
    const body = JSON.parse(text) as Body;
    if (!body || typeof body !== "object") return done();

    // Engagement update for an earlier view: {type:"engage", id, ms, scroll}
    if (body.type === "engage") {
      if (!isViewId(body.id)) return done();
      const ms = Number(body.ms);
      const scroll = Number(body.scroll);
      if (!Number.isFinite(ms) || !Number.isFinite(scroll)) return done();
      const ip = ipFromRequest(req);
      const e = { id: body.id, visitor: visitorId(ip, ua), ms, scroll };
      after(async () => {
        try {
          if (!(await rateLimit(trackLimitKey(ip), 240, 60)).ok) return;
          await recordEngagement(e);
        } catch (err) {
          console.warn("[track] engagement not recorded:", (err as Error).message);
        }
      });
      return done();
    }

    const path = normalizePath(body.path);
    if (!path) return done();

    const utm = typeof body.utm === "string" ? { source: body.utm } : ((body.utm ?? {}) as { source?: unknown; medium?: unknown });
    const medium = typeof utm.medium === "string" ? utm.medium.slice(0, 40) : "";
    const fromUtm = utmSource(utm.source);
    const ref = referrerHost(body.ref);

    const ip = ipFromRequest(req);
    const view = {
      ...(isViewId(body.id) ? { id: body.id } : {}),
      path,
      country: countryFrom(req.headers),
      device: deviceFrom(ua),
      visitor: visitorId(ip, ua),
    };
    const requestHosts = [req.url, req.headers.get("x-forwarded-host"), req.headers.get("host")];

    after(async () => {
      try {
        // Per visitor: 30 views a minute; site-wide: 20k a day (stops floods that would bloat the database).
        if (await checkLimits([trackLimitKey(ip), 30, 60], ["track:global:day", 20_000, 86_400])) return;
        // The same visitor reloading the same page within 30 minutes counts once (no inflating a page's views).
        if (!(await rateLimit(`trackview:${view.visitor}:${path}`, 1, 1800)).ok) return;
        let referrer = ref;
        if (referrer && hostsOf(...requestHosts, await getSetting("seo.siteUrl")).has(referrer)) referrer = ""; // internal
        if (fromUtm) referrer = fromUtm; // utm_source wins
        await recordView({ ...view, referrer, source: classifySource(referrer, medium) });
      } catch (err) {
        console.warn("[track] view not recorded:", (err as Error).message);
      }
    });
  } catch {
    // malformed body — ignore
  }
  return done();
}
