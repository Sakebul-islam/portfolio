"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { audit, clientInfo, rateLimit, waitText } from "@/lib/security";
import {
  queueNewsletterPost,
  sendNewsletterBatch,
  sendTestToOwner,
  setNewsletterAutoSend,
  stopNewsletterSending,
  unqueueNewsletterPost,
} from "@/lib/features/newsletter";

type Result = { ok?: boolean; error?: string; message?: string };

const refresh = () => revalidatePath("/admin/newsletter");
const fail = (err: unknown): Result => ({ error: (err as Error)?.message || "Something went wrong." });

/** Auto-send new posts on/off. Turning it on never sends posts published while it was off. */
export async function setNewsletterAuto(on: boolean): Promise<Result> {
  await requireAdmin();
  try {
    await setNewsletterAutoSend(Boolean(on));
  } catch (err) {
    return fail(err);
  }
  await audit("newsletter_auto", true, on ? "on" : "off");
  refresh();
  return { ok: true };
}

/** Emails the newest published post to the site owner (mailConfig().owner) only. */
export async function sendNewsletterTest(): Promise<Result> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limit = await rateLimit(`newsletter-test:${ip}`, 10, 3600);
  if (!limit.ok) return { error: `Please wait ${waitText(limit.retryAfterSec)} before sending another test.` };
  try {
    const { to, title } = await sendTestToOwner();
    return { ok: true, message: `Test of “${title}” sent to ${to}` };
  } catch (err) {
    return fail(err);
  }
}

/** "Send this post now": queue it first and start the first batch right away. */
export async function sendPostNow(postId: string): Promise<Result> {
  await requireAdmin();
  if (!isUuid(postId)) return { error: "Pick a post." };
  let slug = "";
  try {
    ({ slug } = await queueNewsletterPost(postId));
  } catch (err) {
    return fail(err);
  }
  await audit("newsletter_queue", true, slug);
  let message = "Queued — it goes out with the next scheduler run (every 5 minutes).";
  try {
    const summary = await sendNewsletterBatch();
    if (/^newsletter: sent/.test(summary)) message = summary.replace(/^newsletter: /, "Started: ");
    else if (/Gmail not set up/.test(summary)) message = "Queued — but Gmail isn't set up yet, so nothing can be sent.";
  } catch (err) {
    console.warn("[newsletter] immediate batch failed", (err as Error).message);
  }
  refresh();
  return { ok: true, message };
}

export async function removeFromNewsletterQueue(postId: string): Promise<Result> {
  await requireAdmin();
  if (!isUuid(postId)) return { error: "Invalid post." };
  try {
    await unqueueNewsletterPost(postId);
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true };
}

/** Stops the post that's mid-send. It counts as sent (to whoever already got it), so it's never restarted. */
export async function stopNewsletterSend(): Promise<Result> {
  await requireAdmin();
  try {
    const stopped = await stopNewsletterSending();
    if (!stopped) return { error: "Nothing is being sent right now." };
    await audit("newsletter_stop", true, `${stopped.sent} sent`);
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true };
}

/** Removes a subscriber for good (they can sign up again later). */
export async function deleteSubscriber(id: string): Promise<Result> {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid subscriber." };
  if (!db) return { error: "Database not connected." };
  try {
    await db.delete(schema.subscribers).where(eq(schema.subscribers.id, id));
  } catch (err) {
    return fail(err);
  }
  await audit("subscriber_deleted", true);
  refresh();
  return { ok: true };
}
