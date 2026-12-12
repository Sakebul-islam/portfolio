"use server";
import { asc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { personalEmail, sendReply, signatureFromProfile } from "@/lib/mailer";
import { rateLimit, waitText } from "@/lib/security";
import { getProfile } from "@/lib/settings";

const need = () => {
  if (!db) throw new Error("Database not connected.");
  return db;
};
const refresh = () => revalidatePath("/admin", "layout"); // updates the list + sidebar unread badge

export async function setMessageRead(id: string, read: boolean) {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid message." };
  await need().update(schema.messages).set({ read }).where(eq(schema.messages.id, id));
  refresh();
  return { ok: true };
}

export async function markAllRead() {
  await requireAdmin();
  await need().update(schema.messages).set({ read: true }).where(eq(schema.messages.read, false));
  refresh();
}

export async function deleteMessage(id: string) {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid message." };
  await need().delete(schema.messages).where(eq(schema.messages.id, id));
  refresh();
  return { ok: true };
}

export async function deleteMessages(ids: string[]) {
  await requireAdmin();
  const clean = (Array.isArray(ids) ? ids : []).filter(isUuid).slice(0, 200);
  if (clean.length) await need().delete(schema.messages).where(inArray(schema.messages.id, clean));
  refresh();
  return { ok: true, count: clean.length };
}

export type SentReply = { id: string; body: string; fromAddress: string; sentAt: string };

/**
 * Replies to a contact-form message by email, from Admin → Inbox or a lead in Admin → Leads (which passes its
 * own `rawSubject`). Sent from your domain mailbox when it's
 * set up (Settings → Email), otherwise from Gmail. Later replies thread under the earlier ones; each is kept
 * under the message, and a new lead moves to "Talking".
 */
export async function replyToMessage(id: string, rawBody: string, via?: string, rawSubject?: string): Promise<{ ok: true; reply: SentReply; unsaved?: boolean } | { error: string }> {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid message." };
  const body = String(rawBody ?? "").replace(/\r\n?/g, "\n").trim();
  if (!body) return { error: "Write your reply first." };
  if (body.length > 10_000) return { error: "That reply is too long (10,000 characters max)." };
  const customSubject = String(rawSubject ?? "").replace(/[\r\n]+/g, " ").trim();
  if (customSubject.length > 200) return { error: "The subject is too long (200 characters max)." };

  const limit = await rateLimit("reply:admin", 40, 3600); // stops a runaway loop, never normal use
  if (!limit.ok) return { error: `Too many replies in a short time. Try again in ${waitText(limit.retryAfterSec)}.` };

  const d = need();
  const [m] = await d.select().from(schema.messages).where(eq(schema.messages.id, id)).limit(1);
  if (!m) return { error: "That message no longer exists." };
  const earlier = await d
    .select({ emailId: schema.messageReplies.emailId, subject: schema.messageReplies.subject })
    .from(schema.messageReplies)
    .where(eq(schema.messageReplies.messageId, id))
    .orderBy(asc(schema.messageReplies.sentAt));

  const profile = await getProfile();
  const subject = customSubject || earlier[0]?.subject || "Re: your message on sakebul.com";
  const when = m.createdAt.toLocaleString("en-US", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });
  const ids = earlier.map((r) => r.emailId).filter(Boolean);
  const { html, text } = personalEmail(body, signatureFromProfile(profile), { name: m.name, when, text: m.message });

  let sent;
  try {
    sent = await sendReply({
      to: m.email,
      subject,
      text,
      html,
      // Thread follow-ups under the previous reply in the client's inbox.
      ...(ids.length > 0 && { headers: { "In-Reply-To": ids[ids.length - 1], References: ids.join(" ") } }),
    }, via === "gmail" || via === "domain" ? via : undefined);
  } catch (err) {
    console.error("[inbox] reply failed", (err as Error).message);
    return { error: `Couldn't send: ${(err as Error).message}` };
  }

  // The email is out: from here on, a database problem must not look like a failed send (you'd send it twice).
  let reply: SentReply = { id: crypto.randomUUID(), body, fromAddress: sent.from, sentAt: new Date().toISOString() };
  let unsaved = false;
  try {
    const [row] = await d
      .insert(schema.messageReplies)
      .values({ messageId: id, body, subject, fromAddress: sent.from, emailId: sent.messageId })
      .returning();
    reply = { id: row.id, body: row.body, fromAddress: row.fromAddress, sentAt: row.sentAt.toISOString() };
    await d
      .update(schema.messages)
      .set({ read: true, ...(m.stage === "new" && { stage: "talking" }) })
      .where(eq(schema.messages.id, id));
  } catch (err) {
    unsaved = true;
    console.error("[inbox] reply sent, but saving it failed", (err as Error).message);
  }
  refresh();
  return { ok: true, reply, ...(unsaved && { unsaved }) };
}
