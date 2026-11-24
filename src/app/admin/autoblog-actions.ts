"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { audit, clientInfo, rateLimit, waitText } from "@/lib/security";
import {
  DEFAULT_CONFIG,
  FEEDS_VERSION,
  TIMEZONES,
  getConfig,
  getCovers,
  saveConfig,
  saveCovers,
  toMinutes,
  type AutoblogConfig,
  type Cover,
} from "@/lib/autoblog/config";

/** Sources are fetched in parallel with a short timeout each, so a few hundred stay fast. */
const MAX_FEEDS = 300;
import { testFeed } from "@/lib/autoblog/feeds";
import { advanceRun, createManualRun } from "@/lib/autoblog/pipeline";

type Result = { ok?: boolean; error?: string; message?: string };

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const https = (u: string) => {
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
};

/** Validates and saves the whole auto-blog configuration. */
export async function saveAutoblog(input: AutoblogConfig): Promise<Result> {
  await requireAdmin();
  const c = { ...DEFAULT_CONFIG, ...input };
  if (!TIME.test(c.researchTime) || !TIME.test(c.publishTime)) return { error: "Times must look like 09:55." };
  const gap = toMinutes(c.publishTime) - toMinutes(c.researchTime);
  if (gap < 5) return { error: "Publish time must be at least 5 minutes after the research time (same day)." };
  if (toMinutes(c.researchTime) % 5 || toMinutes(c.publishTime) % 5) return { error: "Use times in 5-minute steps — like 09:55 or 10:00." };
  if (!TIMEZONES.includes(c.timezone)) return { error: "Unknown time zone." };
  const days = [...new Set(c.days.map(Number))].filter((d) => d >= 0 && d <= 6).sort();
  if (!days.length) return { error: "Pick at least one posting day." };
  const seen = new Set<string>();
  const feeds = c.feeds
    .map((f) => ({
      label: String(f.label ?? "").trim().slice(0, 60),
      url: String(f.url ?? "").trim(),
      enabled: Boolean(f.enabled),
      ...(f.group ? { group: String(f.group).trim().slice(0, 40) } : {}),
    }))
    .filter((f) => f.url && !seen.has(f.url) && seen.add(f.url));
  if (feeds.some((f) => !https(f.url))) return { error: "Every source must be an https:// feed URL." };
  if (!feeds.some((f) => f.enabled)) return { error: "Enable at least one source." };
  if (feeds.length > MAX_FEEDS) return { error: `Up to ${MAX_FEEDS} sources.` };

  const cfg: AutoblogConfig = {
    enabled: Boolean(c.enabled),
    timezone: c.timezone,
    researchTime: c.researchTime,
    publishTime: c.publishTime,
    days,
    mode: c.mode === "draft" ? "draft" : "publish",
    focus: String(c.focus).trim().slice(0, 1500) || DEFAULT_CONFIG.focus,
    avoid: String(c.avoid).trim().slice(0, 800),
    tone: (["friendly", "professional", "technical"] as const).includes(c.tone) ? c.tone : "friendly",
    length: (["short", "medium", "long"] as const).includes(c.length) ? c.length : "medium",
    freshHours: Math.min(24, Math.max(6, Math.round(Number(c.freshHours) || 24))),
    coverMode: (["source", "web", "ai", "library"] as const).includes(c.coverMode) ? c.coverMode : "source",
    notifyEmail: Boolean(c.notifyEmail),
    shareLinkedIn: Boolean(c.shareLinkedIn),
    feeds: feeds.map((f) => ({ ...f, label: f.label || new URL(f.url).hostname.replace(/^www\./, "") })),
    feedsVersion: FEEDS_VERSION,
  };
  // Remember when the schedule itself changed: if today's run already failed, a new time gives today another try.
  const prev = await getConfig();
  const scheduleChanged =
    prev.researchTime !== cfg.researchTime || prev.publishTime !== cfg.publishTime || prev.timezone !== cfg.timezone || prev.days.join() !== cfg.days.join();
  cfg.scheduleChangedAt = scheduleChanged ? new Date().toISOString() : prev.scheduleChangedAt;
  try {
    await saveConfig(cfg);
  } catch (err) {
    return { error: (err as Error).message };
  }
  await audit("autoblog_saved", true, `${cfg.enabled ? "on" : "off"} ${cfg.researchTime}→${cfg.publishTime} ${cfg.timezone} ${cfg.mode}`);
  revalidatePath("/admin/autoblog");
  return { ok: true };
}

/** Quick on/off switch from the status card. */
export async function setAutoblogEnabled(enabled: boolean): Promise<Result> {
  await requireAdmin();
  const cfg = await getConfig();
  await saveConfig({ ...cfg, enabled });
  await audit("autoblog_toggled", true, enabled ? "on" : "off");
  revalidatePath("/admin/autoblog");
  return { ok: true };
}

export async function testSource(url: string): Promise<Result & { count?: number; latest?: { title: string; date: string } | null }> {
  await requireAdmin();
  if (!https(url)) return { error: "Use an https:// feed URL." };
  try {
    const r = await testFeed(url);
    if (!r.count) return { error: "No articles found — is this an RSS or Atom feed URL?" };
    return { ok: true, count: r.count, latest: r.latest ? { title: r.latest.title, date: r.latest.date } : null };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/* ───────── runs ───────── */

export type RunView = {
  id: string;
  trigger: string;
  stage: string;
  topic: string;
  error: string;
  log: string;
  postId: string | null;
  createdAt: string;
  publishAt: string;
};

const view = (r: typeof schema.autoblogRuns.$inferSelect): RunView => ({
  id: r.id,
  trigger: r.trigger,
  stage: r.stage,
  topic: r.topic,
  error: r.error,
  log: r.log,
  postId: r.postId,
  createdAt: r.createdAt.toISOString(),
  publishAt: r.publishAt.toISOString(),
});

/** "Run now": creates a run; the page then calls stepRun() until it's done. */
export async function startRun(mode: "publish" | "draft"): Promise<Result & { run?: RunView }> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limit = await rateLimit(`autoblog-run:${ip}`, 6, 3600);
  if (!limit.ok) return { error: `Limit reached — try again in ${waitText(limit.retryAfterSec)}.` };
  try {
    const run = await createManualRun(mode);
    await audit("autoblog_run", true, mode);
    return { ok: true, run: view(run) };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function stepRun(id: string): Promise<Result & { run?: RunView; more?: boolean; waitingUntil?: string }> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  const r = await advanceRun(id);
  const [row] = await db.select().from(schema.autoblogRuns).where(eq(schema.autoblogRuns.id, id));
  if (r.stage === "published" || r.stage === "draft") revalidatePath("/admin/posts");
  return { ok: true, more: r.more, message: r.message, waitingUntil: r.waitingUntil, run: row ? view(row) : undefined };
}

/** Marks a stuck/failed run as skipped so the scheduler moves on. */
export async function cancelRun(id: string): Promise<Result> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  await db.update(schema.autoblogRuns).set({ stage: "skipped", lockedUntil: null, updatedAt: new Date() }).where(eq(schema.autoblogRuns.id, id));
  revalidatePath("/admin/autoblog");
  return { ok: true };
}

/* ───────── cover library ───────── */

export async function addCover(c: Cover): Promise<Result> {
  await requireAdmin();
  if (!https(c.url)) return { error: "Upload an image or paste an https:// image URL." };
  if (!String(c.desc ?? "").trim()) return { error: "Describe what the photo shows — the AI uses it to match covers to posts." };
  const list = await getCovers();
  if (list.some((x) => x.url === c.url)) return { error: "That photo is already in the library." };
  await saveCovers([
    ...list,
    { url: c.url.trim(), desc: c.desc.trim().slice(0, 200), credit: String(c.credit ?? "").trim().slice(0, 80), creditUrl: https(c.creditUrl) ? c.creditUrl.trim() : "" },
  ]);
  revalidatePath("/admin/autoblog");
  return { ok: true };
}

export async function removeCover(url: string): Promise<Result> {
  await requireAdmin();
  await saveCovers((await getCovers()).filter((x) => x.url !== url));
  revalidatePath("/admin/autoblog");
  return { ok: true };
}


/* ───────── LinkedIn ───────── */

async function latestPublished() {
  const { and, desc, lte } = await import("drizzle-orm");
  const [post] = await db!
    .select()
    .from(schema.posts)
    .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))
    .orderBy(desc(schema.posts.publishedAt))
    .limit(1);
  return post ?? null;
}

/** Writes the LinkedIn text for the newest published post WITHOUT posting it (to check the style). */
export async function previewLinkedinPost(): Promise<Result & { preview?: string; title?: string }> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  const post = await latestPublished();
  if (!post) return { error: "No published post yet." };
  const { writeLinkedinPost } = await import("@/lib/autoblog/linkedin-post");
  const d = await writeLinkedinPost(post);
  return { ok: true, title: post.title, preview: `${d.text}\n\n${d.hashtags.map((t) => `#${t}`).join(" ")}` };
}

/** Shares the newest published post on LinkedIn now (the admin clicked "Share latest post now"). */
export async function shareLatestOnLinkedin(): Promise<Result> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  const { ip } = await clientInfo();
  const rl = await rateLimit(`linkedin-share:${ip}`, 5, 3600);
  if (!rl.ok) return { error: `Too many shares — try again in ${waitText(rl.retryAfterSec)}.` };
  const post = await latestPublished();
  if (!post) return { error: "No published post yet." };
  try {
    const { sharePostOnLinkedin } = await import("@/lib/autoblog/linkedin-post");
    const r = await sharePostOnLinkedin(post);
    await audit("linkedin_shared", true, post.slug);
    return { ok: true, message: r.url };
  } catch (err) {
    await audit("linkedin_shared", false, (err as Error).message.slice(0, 200));
    return { error: (err as Error).message };
  }
}

export async function disconnectLinkedin(): Promise<Result> {
  await requireAdmin();
  const { linkedinDisconnect } = await import("@/lib/linkedin");
  await linkedinDisconnect();
  const cfg = await getConfig();
  if (cfg.shareLinkedIn) await saveConfig({ ...cfg, shareLinkedIn: false });
  await audit("linkedin_disconnected", true, "");
  revalidatePath("/admin/autoblog");
  return { ok: true };
}