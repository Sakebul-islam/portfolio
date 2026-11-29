import "server-only";
import { createHash } from "node:crypto";
import { and, count, countDistinct, desc, eq, gte, inArray, like, lt, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Analytics (feature 1) — privacy-friendly page-view counting.
 *
 * - No cookies, no raw IPs, no full user agents are stored. A visitor is a daily-rotating, salted hash
 *   (UTC date + ADMIN_SECRET + IP + UA), so the same person can't be followed across days.
 * - Collected by src/app/api/track/route.ts (beacon from src/components/Tracker.tsx).
 * - Rows older than RETENTION_DAYS are deleted by the daily maintenance job.
 */

/**
 * Page views are kept for 90 days. Long enough for a quarter-over-quarter view; short enough that the
 * `page_views` table (and the dashboard's aggregate scans over it) stay small on the free tier.
 */
export const RETENTION_DAYS = 90;
/** Days are bucketed in the owner's time zone. Asia/Dhaka is UTC+6 all year (no DST). */
export const ANALYTICS_TZ = "Asia/Dhaka";
const TZ_OFFSET = "+06:00";
export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];

export type Source = "search" | "ai" | "social" | "dev" | "email" | "referral" | "direct";
export type Device = "mobile" | "tablet" | "desktop";

const DAY_MS = 86_400_000;
const pv = schema.pageViews;

/* ───────── collection helpers (used by /api/track) ───────── */

const BOT_UA = /bot|crawler|spider|slurp|facebookexternalhit|preview|lighthouse|headlesschrome|pingdom|uptime|sakebul-uptime-monitor/i;

/** Crawlers, link previews, monitors and empty user agents are never counted. */
export const isBot = (ua: string) => !ua.trim() || BOT_UA.test(ua);

/** Site path without query/hash or trailing slash; null when it shouldn't be counted. */
export function normalizePath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  let path = raw.trim().split(/[?#]/, 1)[0];
  // Must be a plain site path: "/\evil.com" or "//evil.com" would open another site when shown as a link.
  if (!path.startsWith("/") || path.startsWith("//") || /[\u0000-\u001f\u007f\\\s<>"'`]/.test(path)) return null;
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  if (path.length > 300) return null;
  const lower = path.toLowerCase();
  if (lower.startsWith("/admin") || lower.startsWith("/api") || lower.startsWith("/_next")) return null;
  const door = (process.env.ADMIN_LOGIN_PATH ?? "").replace(/^\/+|\/+$/g, "").toLowerCase();
  if (door && lower === `/${door}`) return null; // never reveal the secret login address in stats
  return path;
}

const stripWww = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Referrer URL → bare host ("news.ycombinator.com"), or "" when missing/invalid. */
export function referrerHost(ref: unknown): string {
  if (typeof ref !== "string" || !ref || ref.length > 2000) return "";
  try {
    const u = new URL(ref);
    if (!["http:", "https:", "android-app:"].includes(u.protocol)) return "";
    return stripWww(u.hostname).slice(0, 200);
  } catch {
    return "";
  }
}

/** utm_source value, cleaned to a short host-like token ("chatgpt.com", "newsletter"). */
export function utmSource(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const v = raw.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split("/")[0];
  return stripWww(v).replace(/[^a-z0-9._-]/g, "").slice(0, 60);
}

/** Own hostnames (request host + configured site URL), so internal navigation isn't counted as a referral. */
export function hostsOf(...values: (string | null | undefined)[]) {
  const out = new Set<string>();
  for (const v of values) {
    if (!v) continue;
    try {
      out.add(stripWww(new URL(v.includes("://") ? v : `http://${v}`).hostname));
    } catch {}
  }
  return out;
}

// First match wins (AI before search so gemini.google.com isn't "Google"; mail before search for mail.google.com).
const RULES: [Source, string[]][] = [
  ["ai", ["chatgpt.com", "chat.openai.com", "perplexity.ai", "claude.ai", "gemini.google.com", "copilot.microsoft.com", "you.com", "phind.com", "meta.ai", "deepseek"]],
  ["email", ["mail."]],
  ["search", ["google.", "bing.", "duckduckgo.", "yahoo.", "yandex.", "baidu.", "ecosia."]],
  ["social", ["linkedin.", "lnkd.in", "facebook.", "fb.", "instagram.", "x.com", "t.co", "twitter.", "reddit.", "youtube.", "threads."]],
  ["dev", ["github.", "stackoverflow.", "dev.to", "medium.", "hashnode."]],
];
// Bare utm_source names that don't look like hosts.
const UTM_ALIASES: Record<string, Source> = {
  chatgpt: "ai",
  openai: "ai",
  perplexity: "ai",
  claude: "ai",
  gemini: "ai",
  copilot: "ai",
  phind: "ai",
  x: "social",
  newsletter: "email",
  email: "email",
};

function hostMatches(host: string, pattern: string) {
  if (pattern.endsWith(".")) {
    // "google." → google.com, news.google.co.uk, utm_source=google
    return host === pattern.slice(0, -1) || host.startsWith(pattern) || host.includes(`.${pattern}`);
  }
  if (!pattern.includes(".")) return host.includes(pattern); // "deepseek"
  return host === pattern || host.endsWith(`.${pattern}`);
}

/** Where a visit came from, by referrer host (or utm_source) and utm_medium. */
export function classifySource(host: string, medium = ""): Source {
  if (/^(e-?mail|newsletter)$/i.test(medium.trim())) return "email";
  if (!host) return "direct";
  if (UTM_ALIASES[host]) return UTM_ALIASES[host];
  for (const [source, patterns] of RULES) if (patterns.some((p) => hostMatches(host, p))) return source;
  return "referral";
}

/**
 * Two-letter country code from Netlify's geo header ("" when unknown). Only Netlify's own header is used:
 * headers like cf-ipcountry or x-country pass straight through from the visitor, so they could be faked.
 */
export function countryFrom(headers: Headers): string {
  const ok = (v: unknown) => {
    const c = typeof v === "string" ? v.trim().toUpperCase() : "";
    return /^[A-Z]{2}$/.test(c) && c !== "XX" ? c : "";
  };
  const nf = headers.get("x-nf-geo"); // Netlify: base64-encoded JSON { country: { code } }
  if (nf) {
    for (const decode of [() => Buffer.from(nf, "base64").toString("utf8"), () => nf]) {
      try {
        const code = ok((JSON.parse(decode()) as { country?: { code?: string } })?.country?.code);
        if (code) return code;
      } catch {}
    }
  }
  return "";
}

export const deviceFrom = (ua: string): Device => (/ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop");

/** Daily-rotating anonymous id: same browser + IP → same id for one UTC day only. Not reversible without ADMIN_SECRET. */
export function visitorId(ip: string, ua: string, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  return createHash("sha256").update(`${day}:${process.env.ADMIN_SECRET ?? ""}:${ip}:${ua}`).digest("hex").slice(0, 32);
}

/** Rate-limit key for the beacon — a salted hash, so raw IPs never reach the rate_limits table. */
export const trackLimitKey = (ip: string) =>
  `track:${createHash("sha256").update(`${process.env.ADMIN_SECRET ?? ""}:rl:${ip}`).digest("hex").slice(0, 24)}`;

export type ViewInput = { path: string; referrer: string; source: Source; country: string; device: Device; visitor: string };

export async function recordView(view: ViewInput & { id?: string }) {
  if (!db) return;
  await db.insert(pv).values(view).onConflictDoNothing();
}

export const isViewId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

/**
 * Engagement for a view, sent when the reader leaves or hides the tab: visible time and deepest scroll.
 * Only the same (daily-hashed) visitor can update their own view, within 3 hours, and values only grow.
 */
export async function recordEngagement(e: { id: string; visitor: string; ms: number; scroll: number }) {
  if (!db) return;
  const ms = Math.min(Math.max(Math.round(e.ms), 0), 30 * 60_000); // cap at 30 min (tab left open)
  const scroll = Math.min(Math.max(Math.round(e.scroll), 0), 100);
  await db
    .update(pv)
    .set({ durationMs: sql`greatest(${pv.durationMs}, ${ms})`, scroll: sql`greatest(${pv.scroll}, ${scroll})` })
    .where(and(eq(pv.id, e.id), eq(pv.visitor, e.visitor), gte(pv.createdAt, new Date(Date.now() - 3 * 3_600_000))));
}

/* ───────── maintenance ───────── */

/** Daily: delete page views older than RETENTION_DAYS, and every rate-limit counter that expired over a day ago. */
export async function pruneAnalytics(): Promise<string> {
  if (!db) return "analytics: no database";
  const res = await db.delete(pv).where(lt(pv.createdAt, new Date(Date.now() - RETENTION_DAYS * DAY_MS)));
  const limits = await db.delete(schema.rateLimits).where(lt(schema.rateLimits.resetAt, new Date(Date.now() - DAY_MS)));
  return `analytics: removed ${res.rowCount ?? 0} view(s) older than ${RETENTION_DAYS} days, ${limits.rowCount ?? 0} expired counter(s)`;
}

/* ───────── reporting ───────── */

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: ANALYTICS_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** Calendar day (YYYY-MM-DD) in the analytics time zone. */
export const localDay = (d: Date) => dayFormat.format(d);

/** Midnight (Dhaka) `days - 1` days ago — so "7 days" means today plus the 6 days before. */
function windowStart(days: number, now = new Date()) {
  return new Date(Date.parse(`${localDay(now)}T00:00:00${TZ_OFFSET}`) - (days - 1) * DAY_MS);
}

/** The `days` calendar days starting at `start`, oldest first. */
function dayList(start: Date, days: number) {
  return Array.from({ length: days }, (_, i) => localDay(new Date(start.getTime() + i * DAY_MS + 12 * 3_600_000)));
}

const dayExpr = sql<string>`to_char(${pv.createdAt} at time zone 'Asia/Dhaka', 'YYYY-MM-DD')`;
const aiCount = sql<number>`count(*) filter (where ${pv.source} = 'ai')`.mapWith(Number);

/** Views / unique visitors / AI visits per day since `from` (unique visitors = distinct visitors per day). */
async function daily(from: Date) {
  if (!db) return [];
  return db
    .select({ day: dayExpr, views: count(), visitors: countDistinct(pv.visitor), ai: aiCount })
    .from(pv)
    .where(gte(pv.createdAt, from))
    .groupBy(dayExpr);
}

/** Small summary for the admin dashboard tile. */
export async function visitorSummary(days = 7) {
  const rows = await daily(windowStart(days));
  return {
    views: rows.reduce((s, r) => s + r.views, 0),
    visitors: rows.reduce((s, r) => s + r.visitors, 0),
  };
}

export type DayPoint = { date: string; views: number; visitors: number; ai: number };
export type Totals = { views: number; visitors: number; ai: number };

export type AnalyticsReport = {
  range: Range;
  /** Any page view recorded at all (also outside the range)? */
  hasData: boolean;
  days: DayPoint[];
  current: Totals;
  previous: Totals;
  pages: { path: string; title: string | null; views: number; visitors: number }[];
  /** Visitors by where their visit started (their first view of the day). */
  sources: { source: Source; visitors: number }[];
  referrers: { host: string; source: string; visits: number }[];
  ai: { host: string; visits: number }[];
  countries: { code: string; visitors: number; views: number }[];
  devices: { device: Device; visitors: number }[];
};

const PAGE_TITLES: Record<string, string> = { "/": "Home", "/blog": "Blog", "/contact": "Contact", "/experience": "Experience" };

/** Everything the analytics dashboard shows, as SQL aggregates (rows are never loaded into memory). */
export async function getAnalytics(range: Range): Promise<AnalyticsReport | null> {
  if (!db) return null;
  const start = windowStart(range);
  const prevStart = new Date(start.getTime() - range * DAY_MS);
  const cur = gte(pv.createdAt, start);

  const entries = db
    .selectDistinctOn([pv.visitor], { visitor: pv.visitor, source: pv.source })
    .from(pv)
    .where(cur)
    .orderBy(pv.visitor, pv.createdAt)
    .as("entries");

  const [byDay, pages, sources, referrers, ai, countries, devices] = await Promise.all([
    daily(prevStart),
    db
      .select({ path: pv.path, views: count(), visitors: countDistinct(pv.visitor) })
      .from(pv)
      .where(cur)
      .groupBy(pv.path)
      .orderBy(desc(count()), pv.path)
      .limit(10),
    db.select({ source: entries.source, visitors: count() }).from(entries).groupBy(entries.source).orderBy(desc(count())),
    db
      .select({ host: pv.referrer, source: sql<string>`min(${pv.source})`, visits: count() })
      .from(pv)
      .where(and(cur, ne(pv.referrer, "")))
      .groupBy(pv.referrer)
      .orderBy(desc(count()), pv.referrer)
      .limit(10),
    db
      .select({ host: pv.referrer, visits: count() })
      .from(pv)
      .where(and(cur, eq(pv.source, "ai")))
      .groupBy(pv.referrer)
      .orderBy(desc(count())),
    db
      .select({ code: pv.country, visitors: countDistinct(pv.visitor), views: count() })
      .from(pv)
      .where(cur)
      .groupBy(pv.country)
      .orderBy(desc(countDistinct(pv.visitor)), pv.country)
      .limit(10),
    db.select({ device: pv.device, visitors: countDistinct(pv.visitor) }).from(pv).where(cur).groupBy(pv.device).orderBy(desc(countDistinct(pv.visitor))),
  ]);

  // Totals for this period and the one before (same length), from the per-day rows.
  const startDay = localDay(start);
  const sum = (rows: typeof byDay): Totals => ({
    views: rows.reduce((s, r) => s + r.views, 0),
    visitors: rows.reduce((s, r) => s + r.visitors, 0),
    ai: rows.reduce((s, r) => s + r.ai, 0),
  });
  const current = sum(byDay.filter((r) => r.day >= startDay));
  const previous = sum(byDay.filter((r) => r.day < startDay));

  const map = new Map(byDay.map((r) => [r.day, r]));
  const days = dayList(start, range).map((date) => {
    const r = map.get(date);
    return { date, views: r?.views ?? 0, visitors: r?.visitors ?? 0, ai: r?.ai ?? 0 };
  });

  // Blog post titles for /blog/<slug>.
  const slugs = pages.map((p) => /^\/blog\/([^/]+)$/.exec(p.path)?.[1]).filter((s): s is string => Boolean(s));
  const posts = slugs.length
    ? await db.select({ slug: schema.posts.slug, title: schema.posts.title }).from(schema.posts).where(inArray(schema.posts.slug, slugs))
    : [];
  const titles = new Map(posts.map((p) => [`/blog/${p.slug}`, p.title]));

  const hasData = current.views + previous.views > 0 || (await db.select({ id: pv.id }).from(pv).limit(1)).length > 0;

  return {
    range,
    hasData,
    days,
    current,
    previous,
    pages: pages.map((p) => ({ ...p, title: titles.get(p.path) ?? PAGE_TITLES[p.path] ?? null })),
    sources: sources.map((s) => ({ source: s.source as Source, visitors: s.visitors })),
    referrers,
    ai,
    countries,
    devices: devices.map((d) => ({ device: d.device as Device, visitors: d.visitors })),
  };
}

/* ───────── Blog post analytics ───────── */

/** "Read" = the reader reached at least this deep into the article. */
export const READ_DEPTH = 75;

const engagedFilter = sql`${pv.durationMs} > 0`;
const nullableInt = (v: unknown) => (v == null ? null : Number(v));
const avgMsExpr = sql<number | null>`round(avg(${pv.durationMs}) filter (where ${engagedFilter}))::int`.mapWith(nullableInt);
const medianMsExpr = sql<number | null>`round((percentile_cont(0.5) within group (order by ${pv.durationMs}) filter (where ${engagedFilter}))::numeric)::int`.mapWith(nullableInt);
const engagedExpr = sql<number>`count(*) filter (where ${engagedFilter})`.mapWith(Number);
const readExpr = sql<number>`count(*) filter (where ${engagedFilter} and ${pv.scroll} >= ${READ_DEPTH})`.mapWith(Number);
const avgScrollExpr = sql<number | null>`round(avg(${pv.scroll}) filter (where ${engagedFilter}))::int`.mapWith(nullableInt);
const depthExpr = (at: number) => sql<number>`count(*) filter (where ${engagedFilter} and ${pv.scroll} >= ${at})`.mapWith(Number);
const dhakaHour = sql<number>`extract(hour from ${pv.createdAt} at time zone 'Asia/Dhaka')::int`.mapWith(Number);

export type PostStat = {
  slug: string;
  views: number;
  visitors: number;
  /** Average visible time per view that reported engagement (ms). */
  avgMs: number | null;
  /** % of engaged views that scrolled at least READ_DEPTH. */
  readRate: number | null;
  avgScroll: number | null;
  allTimeViews: number;
  lastViewed: Date | null;
  /** Views per day for the last 14 days (oldest first). */
  trend: number[];
  topSource: string | null;
};

export type PostTotals = { views: number; visitors: number; avgMs: number | null; readRate: number | null };

/** One row per blog post: views, readers, time on page, read-through, trend, last visit. */
export async function getPostStats(days: number): Promise<{ posts: Map<string, PostStat>; totals: PostTotals }> {
  const posts = new Map<string, PostStat>();
  if (!db) return { posts, totals: { views: 0, visitors: 0, avgMs: null, readRate: null } };
  const start = windowStart(days);
  const trendStart = windowStart(14);
  const isPost = like(pv.path, "/blog/%");
  const slugExpr = sql<string>`substring(${pv.path} from 7)`;

  const [ranged, allTime, trendRows, sources, totalsRows] = await Promise.all([
    db
      .select({ slug: slugExpr, views: count(), visitors: countDistinct(pv.visitor), avgMs: avgMsExpr, engaged: engagedExpr, read: readExpr, avgScroll: avgScrollExpr })
      .from(pv)
      .where(and(isPost, gte(pv.createdAt, start)))
      .groupBy(slugExpr),
    db
      .select({ slug: slugExpr, views: count(), last: sql<Date>`max(${pv.createdAt})`.mapWith((v) => new Date(v)) })
      .from(pv)
      .where(isPost)
      .groupBy(slugExpr),
    db
      .select({ slug: slugExpr, day: dayExpr, views: count() })
      .from(pv)
      .where(and(isPost, gte(pv.createdAt, trendStart)))
      .groupBy(slugExpr, dayExpr),
    db
      .selectDistinctOn([slugExpr], { slug: slugExpr, source: pv.source, n: count() })
      .from(pv)
      .where(and(isPost, gte(pv.createdAt, start)))
      .groupBy(slugExpr, pv.source)
      .orderBy(slugExpr, desc(count())),
    db
      .select({ views: count(), visitors: countDistinct(pv.visitor), avgMs: avgMsExpr, engaged: engagedExpr, read: readExpr })
      .from(pv)
      .where(and(isPost, gte(pv.createdAt, start))),
  ]);

  const days14 = dayList(trendStart, 14);
  const trend = new Map<string, number[]>();
  for (const r of trendRows) {
    const arr = trend.get(r.slug) ?? (Array(14).fill(0) as number[]);
    const i = days14.indexOf(r.day);
    if (i >= 0) arr[i] = r.views;
    trend.set(r.slug, arr);
  }
  const rangedBy = new Map(ranged.map((r) => [r.slug, r]));
  const sourceBy = new Map(sources.map((r) => [r.slug, r.source]));
  for (const a of allTime) {
    const r = rangedBy.get(a.slug);
    posts.set(a.slug, {
      slug: a.slug,
      views: r?.views ?? 0,
      visitors: r?.visitors ?? 0,
      avgMs: r?.avgMs ?? null,
      readRate: r && r.engaged ? Math.round((r.read / r.engaged) * 100) : null,
      avgScroll: r?.avgScroll ?? null,
      allTimeViews: a.views,
      lastViewed: a.last,
      trend: trend.get(a.slug) ?? (Array(14).fill(0) as number[]),
      topSource: sourceBy.get(a.slug) ?? null,
    });
  }
  const t = totalsRows[0];
  return {
    posts,
    totals: {
      views: t?.views ?? 0,
      visitors: t?.visitors ?? 0,
      avgMs: t?.avgMs ?? null,
      readRate: t && t.engaged ? Math.round((t.read / t.engaged) * 100) : null,
    },
  };
}

export type PostDetail = {
  days: { date: string; views: number; visitors: number }[];
  views: number;
  visitors: number;
  avgMs: number | null;
  medianMs: number | null;
  readRate: number | null;
  engaged: number;
  /** How far readers got: % of engaged views reaching 25 / 50 / 75 / 100 %. */
  depth: { at: number; pct: number }[];
  sources: { source: string; visits: number }[];
  referrers: { host: string; visits: number }[];
  countries: { code: string; visits: number }[];
  devices: { device: string; visits: number }[];
  /** Views by hour of day (Dhaka), 0–23. */
  hours: number[];
  recent: { at: Date; source: string; referrer: string; country: string; device: string; ms: number; scroll: number }[];
  allTimeViews: number;
  firstViewed: Date | null;
  lastViewed: Date | null;
};

/** Full analytics for one blog post (/blog/<slug>). */
export async function getPostDetail(slug: string, days = 30): Promise<PostDetail | null> {
  if (!db) return null;
  const path = `/blog/${slug}`;
  const start = windowStart(days);
  const inRange = and(eq(pv.path, path), gte(pv.createdAt, start));

  const [byDay, kpiRows, depthRows, sources, referrers, countries, devices, hours, recent, lifeRows] = await Promise.all([
    db.select({ day: dayExpr, views: count(), visitors: countDistinct(pv.visitor) }).from(pv).where(inRange).groupBy(dayExpr),
    db
      .select({ views: count(), visitors: countDistinct(pv.visitor), avgMs: avgMsExpr, medianMs: medianMsExpr, engaged: engagedExpr, read: readExpr })
      .from(pv)
      .where(inRange),
    db.select({ d25: depthExpr(25), d50: depthExpr(50), d75: depthExpr(75), d100: depthExpr(95) }).from(pv).where(inRange),
    db.select({ source: pv.source, visits: count() }).from(pv).where(inRange).groupBy(pv.source).orderBy(desc(count())),
    db
      .select({ host: pv.referrer, visits: count() })
      .from(pv)
      .where(and(inRange, ne(pv.referrer, "")))
      .groupBy(pv.referrer)
      .orderBy(desc(count()))
      .limit(6),
    db.select({ code: pv.country, visits: count() }).from(pv).where(inRange).groupBy(pv.country).orderBy(desc(count())).limit(6),
    db.select({ device: pv.device, visits: count() }).from(pv).where(inRange).groupBy(pv.device).orderBy(desc(count())),
    db.select({ hour: dhakaHour, visits: count() }).from(pv).where(inRange).groupBy(dhakaHour),
    db
      .select({ at: pv.createdAt, source: pv.source, referrer: pv.referrer, country: pv.country, device: pv.device, ms: pv.durationMs, scroll: pv.scroll })
      .from(pv)
      .where(eq(pv.path, path))
      .orderBy(desc(pv.createdAt))
      .limit(8),
    db
      .select({
        views: count(),
        first: sql<Date | null>`min(${pv.createdAt})`.mapWith((v) => (v ? new Date(v) : null)),
        last: sql<Date | null>`max(${pv.createdAt})`.mapWith((v) => (v ? new Date(v) : null)),
      })
      .from(pv)
      .where(eq(pv.path, path)),
  ]);

  const kpi = kpiRows[0];
  const d = depthRows[0];
  const life = lifeRows[0];
  const engaged = kpi?.engaged ?? 0;
  const pct = (x: number | undefined) => (engaged ? Math.round(((x ?? 0) / engaged) * 100) : 0);
  const dayMap = new Map(byDay.map((r) => [r.day, r]));
  const hourArr = Array(24).fill(0) as number[];
  for (const h of hours) hourArr[h.hour] = h.visits;
  return {
    days: dayList(start, days).map((date) => ({ date, views: dayMap.get(date)?.views ?? 0, visitors: dayMap.get(date)?.visitors ?? 0 })),
    views: kpi?.views ?? 0,
    visitors: kpi?.visitors ?? 0,
    avgMs: kpi?.avgMs ?? null,
    medianMs: kpi?.medianMs ?? null,
    readRate: engaged ? pct(kpi?.read) : null,
    engaged,
    depth: [
      { at: 25, pct: pct(d?.d25) },
      { at: 50, pct: pct(d?.d50) },
      { at: 75, pct: pct(d?.d75) },
      { at: 100, pct: pct(d?.d100) },
    ],
    sources,
    referrers,
    countries,
    devices,
    hours: hourArr,
    recent,
    allTimeViews: life?.views ?? 0,
    firstViewed: life?.first ?? null,
    lastViewed: life?.last ?? null,
  };
}

/** 95_000 → "1m 35s" */
export function fmtDuration(ms: number | null | undefined) {
  if (ms == null) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}
