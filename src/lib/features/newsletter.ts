import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { canSendMail, emailShell, escapeHtml, mailConfig, sendMail } from "@/lib/mailer";
import { clearSettingsMemo } from "@/lib/settings";
import { rateLimit } from "@/lib/security";

/**
 * Newsletter (feature 7): subscribers (single opt-in — active the moment they sign up) get one email
 * per newly published post.
 *
 * - The scheduler calls sendNewsletterBatch() every ~5 minutes. Each call emails a small batch
 *   (≤ 20 people, ≤ ~9 s) and saves a cursor after every single email, so a cut-off run never
 *   sends anyone the same post twice.
 * - Only posts published after auto-send was switched on ("enabledAt") are sent automatically,
 *   and only while they're fresh (≤ 7 days) — turning email on never blasts old posts.
 *   Older posts can still be sent on purpose from Admin → Newsletter ("Send this post now").
 * - State lives in the settings table: newsletter.config / .progress / .history / .lock.
 */

const CONFIG_KEY = "newsletter.config";
const PROGRESS_KEY = "newsletter.progress";
const HISTORY_KEY = "newsletter.history";
const LOCK_KEY = "newsletter.lock";

const BATCH = 20; // people per run
const TIME_BUDGET_MS = 9_000; // stop starting new emails after this (keeps the cron request short)
const LOCK_MS = 90_000; // a crashed run frees the lock after this
const FRESH_DAYS = 7; // auto-send only posts published in the last week
const DAILY_CAP = 300; // newsletter emails per day (Gmail allows ~500 in total; leave room for the rest)

export type NewsletterConfig = {
  autoSend: boolean;
  /** Posts published before this are never sent automatically. Reset to "now" whenever auto-send is switched on. */
  enabledAt: string;
  /** Posts the admin asked to send ("Send this post now"), first = next — even if older than enabledAt. */
  queue: string[];
};

export type NewsletterProgress = {
  postId: string;
  /** createdAt (ms ISO) + id of the last subscriber handled — the batch resumes after it. */
  cursor: string | null;
  lastId: string | null;
  sent: number;
  failed: number;
  /** Started from the admin (keeps going even if auto-send is off). */
  manual: boolean;
  startedAt: string;
  /** Why the last failed email failed (shown in the admin). */
  lastError?: string;
};

export type NewsletterHistoryEntry = { postId: string; slug: string; title: string; sent: number; failed: number; at: string; stopped?: boolean; error?: string };

type MailPost = { id: string; slug: string; title: string; excerpt: string; coverUrl: string | null };

/* ───────── settings storage (read straight from the DB: no 30 s memo for job state) ───────── */

async function readRaw(key: string): Promise<string | null> {
  if (!db) return null;
  const [row] = await db.select({ value: schema.settings.value }).from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
  return row?.value ?? null;
}

async function writeRaw(key: string, value: string) {
  if (!db) throw new Error("Database not connected.");
  await db
    .insert(schema.settings)
    .values({ key, value, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  clearSettingsMemo();
}

async function deleteRaw(key: string) {
  if (!db) return;
  await db.delete(schema.settings).where(eq(schema.settings.key, key));
  clearSettingsMemo();
}

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/* ───────── config / progress / history ───────── */

export async function getNewsletterConfig(): Promise<NewsletterConfig> {
  const saved = parseJson<Partial<NewsletterConfig>>(await readRaw(CONFIG_KEY));
  if (saved && typeof saved.enabledAt === "string" && !Number.isNaN(Date.parse(saved.enabledAt))) {
    const queue = Array.isArray(saved.queue) ? saved.queue.filter((id): id is string => typeof id === "string").slice(0, 50) : [];
    return { autoSend: saved.autoSend !== false, enabledAt: saved.enabledAt, queue };
  }
  // First read: start the clock now, so posts published before the newsletter existed are never blasted.
  const cfg: NewsletterConfig = { autoSend: true, enabledAt: new Date().toISOString(), queue: [] };
  if (db) await writeRaw(CONFIG_KEY, JSON.stringify(cfg));
  return cfg;
}

export async function saveNewsletterConfig(cfg: NewsletterConfig) {
  await writeRaw(CONFIG_KEY, JSON.stringify(cfg));
}

/** Switching auto-send ON moves enabledAt to now: posts published while it was off are never sent automatically. */
export async function setNewsletterAutoSend(on: boolean) {
  const cfg = await getNewsletterConfig();
  const next: NewsletterConfig = { ...cfg, autoSend: on, enabledAt: on && !cfg.autoSend ? new Date().toISOString() : cfg.enabledAt };
  await saveNewsletterConfig(next);
  return next;
}

export async function getNewsletterProgress(): Promise<NewsletterProgress | null> {
  const p = parseJson<NewsletterProgress>(await readRaw(PROGRESS_KEY));
  return p && typeof p.postId === "string" ? p : null;
}

export async function getNewsletterHistory(): Promise<NewsletterHistoryEntry[]> {
  const h = parseJson<NewsletterHistoryEntry[]>(await readRaw(HISTORY_KEY));
  return Array.isArray(h) ? h : [];
}

async function addHistory(entry: NewsletterHistoryEntry) {
  await writeRaw(HISTORY_KEY, JSON.stringify([entry, ...(await getNewsletterHistory())].slice(0, 60)));
}

/** Where automatic sending starts: the later of "auto-send switched on" and "7 days ago". */
export function autoWindowStart(cfg: NewsletterConfig, now = new Date()) {
  const enabledAt = new Date(cfg.enabledAt);
  const freshFrom = new Date(now.getTime() - FRESH_DAYS * 86_400_000);
  return enabledAt > freshFrom ? enabledAt : freshFrom;
}

/**
 * "Send this post now": puts a published post at the front of the queue. Only that post is affected —
 * enabledAt stays put, so nothing else older gets sent along with it. A post that was sent before is sent again.
 */
export async function queueNewsletterPost(postId: string) {
  if (!db) throw new Error("Database not connected.");
  const [p] = await db.select({ id: schema.posts.id, slug: schema.posts.slug }).from(schema.posts).where(sendableWhere(postId)).limit(1);
  if (!p) throw new Error("Only published posts can be sent.");
  const progress = await getNewsletterProgress();
  if (progress?.postId === postId) throw new Error("That post is being sent right now.");
  await db.update(schema.posts).set({ newsletterSentAt: null }).where(eq(schema.posts.id, postId));
  const cfg = await getNewsletterConfig();
  await saveNewsletterConfig({ ...cfg, queue: [postId, ...cfg.queue.filter((id) => id !== postId)].slice(0, 50) });
  return p;
}

export async function unqueueNewsletterPost(postId: string) {
  const cfg = await getNewsletterConfig();
  await saveNewsletterConfig({ ...cfg, queue: cfg.queue.filter((id) => id !== postId) });
}

/** Marks the post as emailed (newsletterSentAt = now), logs it and clears the progress. */
async function finishPost(post: Pick<MailPost, "id" | "slug" | "title">, progress: NewsletterProgress, stopped = false) {
  if (!db) return;
  await db.update(schema.posts).set({ newsletterSentAt: new Date() }).where(eq(schema.posts.id, post.id));
  await addHistory({
    postId: post.id,
    slug: post.slug,
    title: post.title,
    sent: progress.sent,
    failed: progress.failed,
    at: new Date().toISOString(),
    ...(stopped && { stopped }),
    ...(progress.failed && progress.lastError ? { error: progress.lastError } : {}),
  });
  await deleteRaw(PROGRESS_KEY);
}

/** Admin "Stop": the post counts as sent (to whoever already got it), so it's never restarted from the top. */
export async function stopNewsletterSending() {
  if (!db) throw new Error("Database not connected.");
  const progress = await getNewsletterProgress();
  if (!progress) return null;
  const [post] = await db
    .select({ id: schema.posts.id, slug: schema.posts.slug, title: schema.posts.title })
    .from(schema.posts)
    .where(eq(schema.posts.id, progress.postId))
    .limit(1);
  if (post) await finishPost(post, progress, true);
  else await deleteRaw(PROGRESS_KEY);
  return progress;
}

/* ───────── single-runner lock (production cron and the local dev clock can share one database) ───────── */

async function acquireLock(): Promise<boolean> {
  if (!db) return false;
  const now = new Date();
  const until = new Date(now.getTime() + LOCK_MS).toISOString();
  const res = await db.execute(sql`
    insert into ${schema.settings} (key, value, encrypted, updated_at)
    values (${LOCK_KEY}, ${until}, false, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
    where ${schema.settings.value} < ${now.toISOString()}
    returning key`);
  return res.rows.length > 0;
}

async function releaseLock() {
  if (!db) return;
  await db
    .update(schema.settings)
    .set({ value: new Date(0).toISOString(), updatedAt: new Date() })
    .where(eq(schema.settings.key, LOCK_KEY))
    .catch(() => {});
}

/* ───────── links & emails ───────── */

export const newToken = () => randomBytes(24).toString("base64url");
export const isToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{20,64}$/.test(t);

export const unsubscribeUrl = (site: string, token: string) => `${site}/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;

const button = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:#d4ff3f;color:#0a0a0b;text-decoration:none;font-weight:700;border-radius:10px;padding:12px 20px;font-size:15px">${escapeHtml(label)}</a>`;


const hostOf = (site: string) => {
  try {
    return new URL(site).host.replace(/^www\./, "");
  } catch {
    return "sakebul.com";
  }
};

/**
 * Someone signed up with an address that unsubscribed earlier. New sign-ups are instant, but a person who
 * opted out is never re-added just because someone typed their address — they get this link to confirm.
 * `origin` is only used in development (so the link opens the local server).
 */
export async function sendResubscribeEmail(email: string, token: string, origin?: string, fresh = false) {
  const c = await mailConfig();
  const base = process.env.NODE_ENV === "development" && origin ? origin.replace(/\/$/, "") : c.site;
  const link = `${base}/api/newsletter/confirm?token=${encodeURIComponent(token)}`;
  const html = emailShell(
    fresh ? "Confirm your subscription" : "Confirm you want new articles again",
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#333">${
      fresh
        ? `Someone (hopefully you) asked to get new articles by <strong>${escapeHtml(c.name)}</strong> at this address.`
        : `This address unsubscribed from new articles by <strong>${escapeHtml(c.name)}</strong> earlier, and someone just asked to subscribe it again.`
    }</p>
<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#333">If that was you, confirm below. You'll get <strong>one email per new post</strong> and can unsubscribe anytime.</p>
<p style="margin:0 0 22px">${button(link, fresh ? "Yes, subscribe me" : "Yes, subscribe me again")}</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#777">Button not working? Paste this link into your browser:<br><a href="${escapeHtml(link)}" style="color:#555;word-break:break-all">${escapeHtml(link)}</a></p>`,
    `Wasn't you? Just ignore this email — you won't be subscribed and won't hear from us again.`,
  );
  const text = `Confirm you want new articles from ${c.name} again:\n\n${link}\n\nWasn't you? Ignore this email — you'll stay unsubscribed.`;
  await sendMail({ to: email, subject: `Confirm your subscription — ${hostOf(c.site)}`, html, text });
}

/** The newsletter email for one post and one subscriber (personal unsubscribe link + RFC 8058 one-click headers). */
export function postEmail(post: MailPost, opts: { site: string; name: string; token: string }) {
  const { site, name, token } = opts;
  const url = `${site}/blog/${post.slug}?utm_source=newsletter&utm_medium=email`;
  const unsub = unsubscribeUrl(site, token);
  const cover = post.coverUrl ? (post.coverUrl.startsWith("/") ? `${site}${post.coverUrl}` : post.coverUrl) : "";
  const body = `${
    cover
      ? `<a href="${escapeHtml(url)}"><img src="${escapeHtml(cover)}" alt="" width="552" style="display:block;width:100%;max-width:552px;height:auto;border-radius:10px;margin:0 0 20px;border:0"></a>`
      : ""
  }<p style="margin:0 0 6px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#888">New article</p>
${post.excerpt ? `<p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#333">${escapeHtml(post.excerpt)}</p>` : ""}
<p style="margin:0 0 8px">${button(url, "Read the article →")}</p>
<p style="margin:18px 0 0;font-size:14px;line-height:1.6;color:#555">— ${escapeHtml(name)}</p>`;
  const footer = `You're getting this because you subscribed to new articles on ${escapeHtml(hostOf(site))}. One email per post.<br><a href="${escapeHtml(unsub)}" style="color:#555">Unsubscribe</a>`;
  return {
    subject: post.title,
    html: emailShell(post.title, body, footer),
    text: `${post.title}\n\n${post.excerpt}\n\nRead the article: ${url}\n\n— ${name}\n\nUnsubscribe: ${unsub}`,
    headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

/** Preview of the newest published post, sent to the site owner only. */
export async function sendTestToOwner(): Promise<{ to: string; title: string }> {
  if (!db) throw new Error("Database not connected.");
  const c = await mailConfig();
  if (!c.user || !c.pass) throw new Error("Gmail isn't set up (Admin → Settings → Contact form email).");
  if (!c.owner) throw new Error("No owner email set (Settings → Contact form email or Profile email).");
  const [post] = await db
    .select({ id: schema.posts.id, slug: schema.posts.slug, title: schema.posts.title, excerpt: schema.posts.excerpt, coverUrl: schema.posts.coverUrl })
    .from(schema.posts)
    .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date())))
    .orderBy(desc(schema.posts.publishedAt))
    .limit(1);
  if (!post) throw new Error("There's no published post yet.");
  const mail = postEmail(post, { site: c.site, name: c.name, token: "test-preview-token-not-real" });
  await sendMail({ to: c.owner, subject: `[Test] ${mail.subject}`, html: mail.html, text: mail.text, headers: mail.headers });
  return { to: c.owner, title: post.title };
}

/* ───────── the batch job ───────── */

const sendableWhere = (id: string) => and(eq(schema.posts.id, id), eq(schema.posts.published, true), lte(schema.posts.publishedAt, new Date()));
const mailPostCols = {
  id: schema.posts.id,
  slug: schema.posts.slug,
  title: schema.posts.title,
  excerpt: schema.posts.excerpt,
  coverUrl: schema.posts.coverUrl,
  newsletterSentAt: schema.posts.newsletterSentAt,
};

/** A failure that isn't about one address (bad login, daily quota, network…) — stop and retry later instead of skipping people. */
/** Short, human-readable reason (no secrets — SMTP replies don't contain the password). */
function describeMailError(err: unknown) {
  const e = err as { code?: string; responseCode?: number; response?: string; message?: string };
  const msg = (e?.response || e?.message || String(err)).replace(/\s+/g, " ").trim();
  return `${e?.responseCode ? `${e.responseCode} ` : e?.code ? `${e.code}: ` : ""}${msg}`.slice(0, 220);
}

function isSystemic(err: unknown) {
  const e = err as { code?: string; responseCode?: number; message?: string };
  if (e?.code === "EENVELOPE") return false;
  if (e?.responseCode && [550, 551, 553].includes(e.responseCode) && !/quota|limit|rate|exceeded|policy/i.test(e.message ?? "")) return false;
  return true;
}

/** Called every ~5 min by src/lib/maintenance.ts. Never throws for one bad address. */
export async function sendNewsletterBatch(): Promise<string> {
  if (!db) return "newsletter: no database";
  if (!(await canSendMail())) return "newsletter: Gmail not set up";
  if (!(await acquireLock())) return "newsletter: another run is sending";
  try {
    return await runBatch();
  } finally {
    await releaseLock();
  }
}

async function runBatch(): Promise<string> {
  const d = db!;
  const now = new Date();
  const cfg = await getNewsletterConfig();
  let progress = await getNewsletterProgress();
  let post: MailPost | null = null;

  // 1) Keep going with the post that's mid-send.
  if (progress) {
    const [p] = await d.select(mailPostCols).from(schema.posts).where(sendableWhere(progress.postId)).limit(1);
    if (!p) {
      await deleteRaw(PROGRESS_KEY); // unpublished or deleted meanwhile
      progress = null;
    } else if (!cfg.autoSend && !progress.manual) {
      return "newsletter: paused (auto-send is off)";
    } else post = p;
  }

  // 2) Posts the admin queued by hand (first = next).
  if (!post && cfg.queue.length) {
    const queue = [...cfg.queue];
    while (!post && queue.length) {
      const id = queue.shift()!;
      const [p] = await d.select(mailPostCols).from(schema.posts).where(and(sendableWhere(id), isNull(schema.posts.newsletterSentAt))).limit(1);
      if (p) {
        post = p;
        progress = { postId: p.id, cursor: null, lastId: null, sent: 0, failed: 0, manual: true, startedAt: now.toISOString() };
        await writeRaw(PROGRESS_KEY, JSON.stringify(progress)); // progress first, then drop it from the queue
      }
    }
    await saveNewsletterConfig({ ...cfg, queue });
  }

  // 3) The oldest fresh post published since auto-send was switched on.
  if (!post && cfg.autoSend) {
    const from = autoWindowStart(cfg, now);
    const [p] = await d
      .select(mailPostCols)
      .from(schema.posts)
      .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, now), gte(schema.posts.publishedAt, from), isNull(schema.posts.newsletterSentAt)))
      .orderBy(asc(schema.posts.publishedAt))
      .limit(1);
    if (p) {
      post = p;
      progress = { postId: p.id, cursor: null, lastId: null, sent: 0, failed: 0, manual: false, startedAt: now.toISOString() };
      await writeRaw(PROGRESS_KEY, JSON.stringify(progress));
    }
  }

  if (!post || !progress) return "newsletter: nothing to send";

  // Next batch of active subscribers after the cursor. Ordered by createdAt truncated to ms (what JS Dates hold) + id,
  // so the saved cursor compares exactly and nobody is skipped or repeated.
  const ms = sql`date_trunc('milliseconds', ${schema.subscribers.createdAt})`;
  const after =
    progress.cursor && progress.lastId
      ? sql`(${ms}, ${schema.subscribers.id}) > (${progress.cursor}::timestamptz, ${progress.lastId}::uuid)`
      : undefined;
  const subs = await d
    .select({ id: schema.subscribers.id, email: schema.subscribers.email, token: schema.subscribers.token, createdAt: schema.subscribers.createdAt })
    .from(schema.subscribers)
    .where(and(eq(schema.subscribers.status, "active"), after))
    .orderBy(ms, asc(schema.subscribers.id))
    .limit(BATCH);

  const c = await mailConfig();
  const started = Date.now();
  let handled = 0;
  let sentNow = 0;
  let stopReason = "";

  for (const s of subs) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    const cap = await rateLimit("newsletter:sent:day", DAILY_CAP, 86_400);
    if (!cap.ok) {
      stopReason = "daily limit reached";
      break;
    }
    try {
      const mail = postEmail(post, { site: c.site, name: c.name, token: s.token });
      await sendMail({ to: s.email, subject: mail.subject, html: mail.html, text: mail.text, headers: mail.headers });
      progress.sent++;
      sentNow++;
    } catch (err) {
      if (isSystemic(err)) {
        // Don't move the cursor: this person gets it on the next run.
        console.warn("[newsletter] paused —", (err as Error).message);
        stopReason = `paused — ${(err as Error).message.slice(0, 120)}`;
        break;
      }
      console.warn(`[newsletter] skipped ${s.email}:`, (err as Error).message);
      progress.failed++;
      progress.lastError = describeMailError(err);
    }
    progress.cursor = s.createdAt.toISOString();
    progress.lastId = s.id;
    handled++;
    await writeRaw(PROGRESS_KEY, JSON.stringify(progress)); // after every email → a cut-off run never repeats anyone
  }

  const done = !stopReason && handled === subs.length && subs.length < BATCH;
  if (done) {
    await finishPost(post, progress);
    return `newsletter: sent ${sentNow} for ${post.slug} (done — ${progress.sent} total${progress.failed ? `, ${progress.failed} failed` : ""})`;
  }
  return `newsletter: sent ${sentNow} for ${post.slug} (${progress.sent} so far${stopReason ? `; ${stopReason}` : ""})`;
}
