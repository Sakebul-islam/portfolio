import { after } from "next/server";
import {
  classifySource,
  clientDetails,
  deviceFrom,
  geoFrom,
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
import { isLocalNetwork, isOwnerNetwork } from "@/lib/features/owner-network";
import { checkLimits, ipFromRequest, isCrossSite, rateLimit } from "@/lib/security";
import { getSetting } from "@/lib/settings";
import { readUserAgent } from "@/lib/user-agent";

/**
 * Page-view beacon (POST {path, ref?, lang?, screen?, utm?: {source, medium, campaign}}) from src/components/Tracker.tsx.
 * Always answers 204 immediately — the view is stored after the response, and nothing (bots, bad input,
 * rate limits, DB errors) is ever reported back to the client.
 */
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

type Body = { type?: unknown; id?: unknown; path?: unknown; ref?: unknown; utm?: unknown; lang?: unknown; screen?: unknown; ms?: unknown; scroll?: unknown };

/** Local dev or a local `next start` — never counted (they share the production database). */
function isLocalRequest(req: Request) {
  if (process.env.NODE_ENV !== "production") return true;
  try {
    return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/i.test(new URL(req.url).hostname) || /\.localhost$/i.test(new URL(req.url).hostname);
  } catch {
    return false;
  }
}

/** The owner's own traffic: this machine, a private network, or a network the admin has been used from. */
async function isOwnerTraffic(ip: string) {
  return isLocalNetwork(ip) || (await isOwnerNetwork(ip));
}

export async function POST(req: Request) {
  try {
    if (isLocalRequest(req)) return done();
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 500);
    if (isBot(ua)) return done();
    if (isCrossSite(req)) return done(); // beacons only come from our own pages

    // Read at most 4 KB (streamed), never the whole body first.
    if (Number(req.headers.get("content-length") ?? 0) > 4096) return done();
    const reader = req.body?.getReader();
    if (!reader) return done();
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel().catch(() => {});
        return done();
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    if (!text) return done();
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
          if (await isOwnerTraffic(ip)) return;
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

    const utm = typeof body.utm === "string" ? { source: body.utm, campaign: undefined } : ((body.utm ?? {}) as { source?: unknown; medium?: unknown; campaign?: unknown });
    const medium = typeof utm.medium === "string" ? utm.medium.slice(0, 40) : "";
    const fromUtm = utmSource(utm.source);
    const ref = referrerHost(body.ref);

    const ip = ipFromRequest(req);
    const view = {
      ...(isViewId(body.id) ? { id: body.id } : {}),
      path,
      ip: ip === "local" || ip === "unknown" ? "" : ip,
      ...geoFrom(req.headers),
      ...readUserAgent(ua),
      ...clientDetails({ lang: body.lang, screen: body.screen, campaign: utm.campaign }),
      device: deviceFrom(ua),
      visitor: visitorId(ip, ua),
    };
    const requestHosts = [req.url, req.headers.get("x-forwarded-host"), req.headers.get("host")];

    after(async () => {
      try {
        if (await isOwnerTraffic(ip)) return; // your own devices and networks never count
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
