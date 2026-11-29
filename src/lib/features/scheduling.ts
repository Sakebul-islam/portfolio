import "server-only";
import { and, desc, eq, gt, gte, inArray, lt, lte } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { db, schema } from "@/db";
import { TAGS } from "@/lib/content";
import { getConfig, zonedInstant, zonedNow, type AutoblogConfig } from "@/lib/autoblog/config";

/**
 * Content calendar (feature 6).
 *
 * A "scheduled" post is simply published = true with a future publishedAt: the public blog already
 * hides posts until publishedAt <= now, but its list is cached — so the scheduler (every 5 minutes)
 * calls releaseScheduledPosts() to refresh the blog the moment a post's time arrives.
 */
export async function releaseScheduledPosts(since: Date): Promise<string> {
  if (!db) return "scheduling: no database";
  const now = new Date();
  const from = Number.isNaN(since.getTime()) || since > now ? new Date(now.getTime() - 10 * 60_000) : since;
  const due = await db
    .select({ slug: schema.posts.slug })
    .from(schema.posts)
    .where(and(eq(schema.posts.published, true), gt(schema.posts.publishedAt, from), lte(schema.posts.publishedAt, now)));
  if (!due.length) return "scheduling: nothing due";
  revalidateTag(TAGS.posts, { expire: 0 });
  for (const p of due) revalidateTag(`post:${p.slug}`, { expire: 0 });
  return `scheduling: released ${due.length} post(s) — ${due.map((p) => p.slug).join(", ")}`;
}

/* ───────── calendar data (admin) ───────── */

export type CalendarPost = {
  id: string;
  title: string;
  slug: string;
  /** "YYYY-MM-DD" / "HH:MM" in the calendar time zone */
  date: string;
  time: string;
  at: string; // ISO
  status: "published" | "scheduled";
};

export type CalendarDraft = { id: string; title: string; slug: string; updatedAt: string };
export type AutoSlot = { date: string; time: string; at: string };

export type CalendarData = {
  month: string; // "YYYY-MM"
  prev: string;
  next: string;
  today: string;
  nowIso: string;
  timezone: string;
  publishTime: string;
  autoblogOn: boolean;
  /** Every date shown in the grid (whole weeks, Sunday first). */
  days: string[];
  posts: CalendarPost[];
  drafts: CalendarDraft[];
  slots: AutoSlot[];
};

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Calendar-date math in UTC (a date's weekday doesn't depend on the time zone). */
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, n: number) => ymd(new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000));
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return ymd(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7);
};

export function parseMonth(raw: unknown, timezone: string) {
  const m = typeof raw === "string" ? raw.match(MONTH_RE) : null;
  const year = m ? Number(m[1]) : 0;
  return m && year >= 2000 && year <= 2100 ? raw as string : zonedNow(timezone).date.slice(0, 7);
}

/** Sunday-first weeks covering the month. */
export function monthGrid(month: string) {
  const first = `${month}-01`;
  const start = addDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay());
  const lastOfMonth = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const end = addDays(lastOfMonth, 6 - new Date(`${lastOfMonth}T00:00:00Z`).getUTCDay());
  const days: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Upcoming auto-blog slots: posting days whose publish time is still ahead and that have no run yet. */
async function autoSlots(cfg: AutoblogConfig, days: string[], now: Date): Promise<AutoSlot[]> {
  if (!db || !cfg.enabled) return [];
  const candidates = days
    .filter((d) => cfg.days.includes(new Date(`${d}T00:00:00Z`).getUTCDay()))
    .map((d) => ({ date: d, at: zonedInstant(d, cfg.publishTime, cfg.timezone) }))
    .filter((s) => s.at > now);
  if (!candidates.length) return [];
  const runs = await db
    .select({ key: schema.autoblogRuns.key })
    .from(schema.autoblogRuns)
    .where(inArray(schema.autoblogRuns.key, candidates.map((s) => `cron:${s.date}`)));
  const taken = new Set(runs.map((r) => r.key));
  return candidates.filter((s) => !taken.has(`cron:${s.date}`)).map((s) => ({ date: s.date, time: cfg.publishTime, at: s.at.toISOString() }));
}

export async function loadCalendar(rawMonth: unknown): Promise<CalendarData | null> {
  if (!db) return null;
  const cfg = await getConfig();
  const tz = cfg.timezone;
  const now = new Date();
  const month = parseMonth(rawMonth, tz);
  const days = monthGrid(month);
  const start = zonedInstant(days[0], "00:00", tz);
  const end = zonedInstant(addDays(days[days.length - 1], 1), "00:00", tz);

  const [rows, drafts, slots] = await Promise.all([
    db
      .select({ id: schema.posts.id, title: schema.posts.title, slug: schema.posts.slug, publishedAt: schema.posts.publishedAt })
      .from(schema.posts)
      .where(and(eq(schema.posts.published, true), gte(schema.posts.publishedAt, start), lt(schema.posts.publishedAt, end)))
      .orderBy(schema.posts.publishedAt),
    db
      .select({ id: schema.posts.id, title: schema.posts.title, slug: schema.posts.slug, updatedAt: schema.posts.updatedAt })
      .from(schema.posts)
      .where(eq(schema.posts.published, false))
      .orderBy(desc(schema.posts.updatedAt))
      .limit(100),
    autoSlots(cfg, days, now),
  ]);

  const posts: CalendarPost[] = rows.map((r) => {
    const at = r.publishedAt!;
    const z = zonedNow(tz, at);
    return { id: r.id, title: r.title, slug: r.slug, date: z.date, time: hhmm(z.minutes), at: at.toISOString(), status: at > now ? "scheduled" : "published" };
  });

  return {
    month,
    prev: shiftMonth(month, -1),
    next: shiftMonth(month, 1),
    today: zonedNow(tz, now).date,
    nowIso: now.toISOString(),
    timezone: tz,
    publishTime: cfg.publishTime,
    autoblogOn: cfg.enabled,
    days,
    posts,
    drafts: drafts.map((d) => ({ id: d.id, title: d.title, slug: d.slug, updatedAt: d.updatedAt.toISOString() })),
    slots,
  };
}
