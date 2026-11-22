"use server";
import { eq } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { after } from "next/server";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getConfig, zonedInstant, zonedNow } from "@/lib/autoblog/config";
import { TAGS } from "@/lib/content";
import { isUuid } from "@/lib/ids";
import { audit } from "@/lib/security";
import { announcePosts } from "@/lib/indexnow";

type Result = { ok?: boolean; error?: string; at?: string };

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MAX_AHEAD_MS = 2 * 366 * 86_400_000;

function validDate(date: unknown): date is string {
  const m = typeof date === "string" ? date.match(DATE_RE) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === date;
}

async function loadPost(id: string) {
  if (!db) throw new Error("Database not connected.");
  if (!isUuid(id)) throw new Error("Unknown post.");
  const [post] = await db
    .select({ id: schema.posts.id, slug: schema.posts.slug, title: schema.posts.title, published: schema.posts.published, publishedAt: schema.posts.publishedAt })
    .from(schema.posts)
    .where(eq(schema.posts.id, id));
  if (!post) throw new Error("That post no longer exists.");
  return post;
}

type Loaded = Awaited<ReturnType<typeof loadPost>>;
const isLive = (p: Loaded, now = new Date()) => p.published && p.publishedAt !== null && p.publishedAt <= now;
const isScheduled = (p: Loaded, now = new Date()) => p.published && p.publishedAt !== null && p.publishedAt > now;

function refresh(slug: string) {
  updateTag(TAGS.posts);
  updateTag(`post:${slug}`);
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/posts");
}

async function scheduleAt(post: Loaded, date: string, time: string): Promise<Result> {
  const { timezone } = await getConfig();
  const at = zonedInstant(date, time, timezone);
  const now = Date.now();
  if (at.getTime() <= now + 60_000) return { error: "Pick a time in the future — use “Publish now” to post right away." };
  if (at.getTime() > now + MAX_AHEAD_MS) return { error: "You can schedule up to two years ahead." };
  await db!.update(schema.posts).set({ published: true, publishedAt: at, updatedAt: new Date() }).where(eq(schema.posts.id, post.id));
  await audit("post_scheduled", true, `${post.slug} → ${at.toISOString()}`);
  refresh(post.slug);
  return { ok: true, at: at.toISOString() };
}

/** Schedules a draft (or moves a scheduled post) to a date + time in the auto-blog time zone. */
export async function schedulePost(id: string, date: string, time: string): Promise<Result> {
  await requireAdmin();
  if (!validDate(date)) return { error: "Pick a valid date." };
  if (!TIME_RE.test(String(time))) return { error: "Pick a valid time (like 10:00)." };
  try {
    const post = await loadPost(id);
    if (isLive(post)) return { error: "This post is already live on the blog." };
    return await scheduleAt(post, date, time);
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** Moves a scheduled post to another day, keeping its time of day. */
export async function reschedulePost(id: string, date: string): Promise<Result> {
  await requireAdmin();
  if (!validDate(date)) return { error: "Pick a valid date." };
  try {
    const post = await loadPost(id);
    if (!isScheduled(post)) return { error: "Only scheduled posts can be moved." };
    const { timezone } = await getConfig();
    const z = zonedNow(timezone, post.publishedAt!);
    const time = `${String(Math.floor(z.minutes / 60)).padStart(2, "0")}:${String(z.minutes % 60).padStart(2, "0")}`;
    return await scheduleAt(post, date, time);
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** Scheduled → back to draft. */
export async function unschedulePost(id: string): Promise<Result> {
  await requireAdmin();
  try {
    const post = await loadPost(id);
    if (!isScheduled(post)) return { error: "This post isn't scheduled." };
    await db!.update(schema.posts).set({ published: false, publishedAt: null, updatedAt: new Date() }).where(eq(schema.posts.id, id));
    await audit("post_unscheduled", true, post.slug);
    refresh(post.slug);
    return { ok: true };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** Publishes a draft or scheduled post immediately. */
export async function publishNow(id: string): Promise<Result> {
  await requireAdmin();
  try {
    const post = await loadPost(id);
    if (isLive(post)) return { error: "This post is already live." };
    const at = new Date();
    await db!.update(schema.posts).set({ published: true, publishedAt: at, updatedAt: at }).where(eq(schema.posts.id, id));
    await audit("post_published_now", true, post.slug);
    refresh(post.slug);
    after(() => announcePosts([post.slug]).catch(() => {})); // search engines hear about it right away
    return { ok: true, at: at.toISOString() };
  } catch (err) {
    return { error: (err as Error).message };
  }
}
