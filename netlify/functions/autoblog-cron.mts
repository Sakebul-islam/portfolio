import { createHmac } from "node:crypto";
import nodemailer from "nodemailer";

/**
 * Netlify Scheduled Function — the site's clock (every 2 minutes).
 *
 * 1. Auto-blog: pokes /api/cron/autoblog, which decides (from Admin → Auto-blog) whether to research,
 *    write or publish. Each poke does one short stage; we keep poking while there's more to do.
 * 2. Uptime: times a request to the homepage and /blog.
 * 3. Maintenance: /api/cron/maintenance records the pings and runs background jobs (scheduled posts,
 *    newsletter, follow-up reminders, daily backup, cleanup).
 * If the site itself is down (so it can't email you), this function emails you directly — at most hourly.
 */
const key = (secret: string, purpose: string) => createHmac("sha256", secret).update(purpose).digest("hex");

async function ping(url: string) {
  const t = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "sakebul-uptime-monitor" } });
    await res.arrayBuffer();
    return { target: new URL(url).pathname, ok: res.ok, status: res.status, ms: Date.now() - t };
  } catch {
    return { target: new URL(url).pathname, ok: false, status: 0, ms: Date.now() - t };
  }
}

async function alertDown(site: string, detail: string) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const to = process.env.CONTACT_TO || user;
  if (!user || !pass || !to) return;
  if (new Date().getUTCMinutes() >= 2) return; // at most one alert per hour while down (first run of the hour)
  const t = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  await t.sendMail({
    from: { name: "sakebul.com monitor", address: user },
    to,
    subject: "🚨 sakebul.com is DOWN",
    text: `Your site ${site} is not responding.\n\n${detail}\n\nChecked at ${new Date().toISOString()}. You'll get this at most once an hour until it recovers.`,
  });
}

export default async function autoblogCron() {
  const site = process.env.URL; // set by Netlify (your primary domain)
  const secret = process.env.ADMIN_SECRET;
  if (!site || !secret) return new Response("Missing URL or ADMIN_SECRET", { status: 500 });
  const started = Date.now();

  // 1) Auto-blog
  let calls = 0;
  let last: unknown = null;
  while (Date.now() - started < 18_000 && calls < 5) {
    calls++;
    try {
      const res = await fetch(`${site}/api/cron/autoblog`, { method: "POST", headers: { "x-cron-key": key(secret, "autoblog-cron") }, signal: AbortSignal.timeout(20_000) });
      last = await res.json().catch(() => null);
      if (!res.ok || !(last as { more?: boolean })?.more) break;
    } catch (err) {
      last = String(err);
      break; // the next tick (2 min later) continues from where this stopped
    }
  }

  // 2) Uptime
  const pings = await Promise.all([ping(`${site}/`), ping(`${site}/blog`)]);

  // 3) Maintenance (also stores the pings)
  let maintenance: unknown = null;
  try {
    const res = await fetch(`${site}/api/cron/maintenance`, {
      method: "POST",
      headers: { "x-cron-key": key(secret, "maintenance-cron"), "content-type": "application/json" },
      body: JSON.stringify({ pings }),
      signal: AbortSignal.timeout(25_000),
    });
    maintenance = await res.json().catch(() => res.status);
  } catch (err) {
    maintenance = String(err);
  }
  if (pings.some((p) => !p.ok) && (typeof maintenance !== "object" || maintenance === null)) {
    await alertDown(site, pings.map((p) => `${p.target}: ${p.ok ? "OK" : `FAILED (status ${p.status})`} in ${p.ms} ms`).join("\n")).catch(() => {});
  }

  console.log("[site-clock]", calls, "autoblog call(s)", JSON.stringify(last), "| pings", JSON.stringify(pings), "| maintenance", JSON.stringify(maintenance));
  return new Response("ok");
}

// Every 5 minutes (UTC). Each run is a serverless invocation, and each one re-reads settings — so this
// is deliberately not every minute. 5 min keeps scheduled posts, newsletters and the autoblog responsive
// while cutting the per-tick database traffic to well under a third.
export const config = { schedule: "*/5 * * * *" };
