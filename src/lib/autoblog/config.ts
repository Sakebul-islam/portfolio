import "server-only";
import { db, schema } from "@/db";
import { clearSettingsMemo, getSetting } from "@/lib/settings";

/* ───────── types & defaults ───────── */

export type Feed = { label: string; url: string; enabled: boolean };
export type Cover = { url: string; desc: string; credit: string; creditUrl: string };

export type AutoblogConfig = {
  enabled: boolean;
  timezone: string;
  /** "HH:MM", 24-hour, in `timezone`. Research starts here… */
  researchTime: string;
  /** …and the post goes live here. */
  publishTime: string;
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
  mode: "publish" | "draft";
  focus: string;
  avoid: string;
  tone: "friendly" | "professional" | "technical";
  length: "short" | "medium" | "long";
  /** Only use stories published within this many hours (falls back to 7 days if nothing is fresh). */
  freshHours: number;
  coverMode: "library" | "ai";
  notifyEmail: boolean;
  feeds: Feed[];
  /** When the schedule (times, days or time zone) was last changed — a change after today's run
   *  failed gives today another try at the new time. */
  scheduleChangedAt?: string;
};

export const DEFAULT_FEEDS: Feed[] = [
  { label: "Next.js blog", url: "https://nextjs.org/feed.xml", enabled: true },
  { label: "React blog", url: "https://react.dev/rss.xml", enabled: true },
  { label: "Chrome for Developers", url: "https://developer.chrome.com/static/blog/feed.xml", enabled: true },
  { label: "web.dev", url: "https://web.dev/static/blog/feed.xml", enabled: true },
  { label: "WebKit (Safari)", url: "https://webkit.org/feed/", enabled: true },
  { label: "GitHub blog", url: "https://github.blog/feed/", enabled: true },
  { label: "Node.js blog", url: "https://nodejs.org/en/feed/blog.xml", enabled: true },
  { label: "TypeScript blog", url: "https://devblogs.microsoft.com/typescript/feed/", enabled: true },
  { label: "Vercel", url: "https://vercel.com/atom", enabled: true },
  { label: "Vite blog", url: "https://vite.dev/blog.rss", enabled: true },
  { label: "Tailwind CSS blog", url: "https://tailwindcss.com/feeds/feed.xml", enabled: true },
  { label: "Deno blog", url: "https://deno.com/feed", enabled: true },
  { label: "Google AI blog", url: "https://blog.google/technology/ai/rss/", enabled: true },
  { label: "OpenAI news", url: "https://openai.com/news/rss.xml", enabled: true },
  { label: "Cloudflare blog", url: "https://blog.cloudflare.com/rss/", enabled: true },
  { label: "Smashing Magazine", url: "https://www.smashingmagazine.com/feed/", enabled: true },
  { label: "Hacker News (front page)", url: "https://news.ycombinator.com/rss", enabled: false },
];

export const DEFAULT_CONFIG: AutoblogConfig = {
  enabled: false,
  timezone: "Asia/Dhaka",
  researchTime: "09:55",
  publishTime: "10:00",
  days: [0, 1, 2, 3, 4, 5, 6],
  mode: "publish",
  focus:
    "Frontend and web development news for React / Next.js developers: framework releases, browser features (CSS, HTML, JS APIs), performance, accessibility, security issues that affect web apps, developer tooling, and AI coding tools.",
  avoid: "Rumours, stock prices, politics, hiring/layoff gossip, and topics already covered in recent posts.",
  tone: "friendly",
  length: "medium",
  freshHours: 48,
  coverMode: "library",
  notifyEmail: true,
  feeds: DEFAULT_FEEDS,
};

export const TIMEZONES = ["Asia/Dhaka", "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "UTC"];

/* ───────── storage (settings table) ───────── */

const CONFIG_KEY = "autoblog.config";
const COVERS_KEY = "autoblog.covers";
const HEARTBEAT_KEY = "autoblog.heartbeat";

async function put(key: string, value: string) {
  if (!db) throw new Error("Database not connected.");
  await db
    .insert(schema.settings)
    .values({ key, value, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  clearSettingsMemo();
}

function parse<T>(raw: string, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function getConfig(): Promise<AutoblogConfig> {
  const saved = parse<Partial<AutoblogConfig>>(await getSetting(CONFIG_KEY), {});
  return { ...DEFAULT_CONFIG, ...saved, feeds: saved.feeds?.length ? saved.feeds : DEFAULT_FEEDS };
}

export async function saveConfig(cfg: AutoblogConfig) {
  await put(CONFIG_KEY, JSON.stringify(cfg));
}

export async function getCovers(): Promise<Cover[]> {
  return parse<Cover[]>(await getSetting(COVERS_KEY), []);
}

export async function saveCovers(list: Cover[]) {
  await put(COVERS_KEY, JSON.stringify(list.slice(0, 200)));
}

/** The cron writes this every time it checks in, so the admin can see the schedule is alive. */
export async function touchHeartbeat() {
  await put(HEARTBEAT_KEY, new Date().toISOString());
}
export async function getHeartbeat() {
  return (await getSetting(HEARTBEAT_KEY)) || null;
}

/* ───────── time helpers (all schedule times are in cfg.timezone) ───────── */

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Current date / weekday / minute-of-day in a time zone. */
export function zonedNow(timeZone: string, at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** UTC instant for "YYYY-MM-DD HH:MM" in a time zone. */
export function zonedInstant(date: string, hhmm: string, timeZone: string) {
  const guess = new Date(`${date}T${hhmm}:00Z`);
  // Offset of the zone at that moment, then correct the guess.
  const local = zonedNow(timeZone, guess);
  const diff = (toMinutes(hhmm) - local.minutes + (local.date === date ? 0 : local.date > date ? -1440 : 1440)) * 60_000;
  return new Date(guess.getTime() + diff);
}

/** Next scheduled research + publish moments (for the admin status card). */
export function nextSchedule(cfg: AutoblogConfig, from = new Date()) {
  for (let i = 0; i < 8; i++) {
    const day = new Date(from.getTime() + i * 86_400_000);
    const z = zonedNow(cfg.timezone, day);
    if (!cfg.days.includes(z.weekday)) continue;
    const research = zonedInstant(z.date, cfg.researchTime, cfg.timezone);
    const publish = zonedInstant(z.date, cfg.publishTime, cfg.timezone);
    if (publish > from) return { research, publish, date: z.date };
  }
  return null;
}
