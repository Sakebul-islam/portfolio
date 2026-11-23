"use server";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { personalEmail, sendReply } from "@/lib/mailer";
import { EMAIL_RE, rateLimit, waitText } from "@/lib/security";
import { getProfile } from "@/lib/settings";

export type ComposeState = { ok?: boolean; error?: string; sentTo?: string } | undefined;

const MAX_RECIPIENTS = 10;

/** "a@x.com, b@y.com; c@z.com" → clean, de-duplicated list (or an error naming the bad address). */
function parseAddresses(raw: string, label: string): { list: string[] } | { error: string } {
  const list = [
    ...new Set(
      raw
        .split(/[,;\s]+/)
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const bad = list.find((a) => a.length > 254 || !EMAIL_RE.test(a));
  if (bad) return { error: `“${bad}” in ${label} isn't a valid email address.` };
  return { list };
}

/**
 * Admin → Send email: writes to anyone from your own address (your domain mailbox when it's set up in
 * Settings → Email, otherwise Gmail). Each email is kept on the page's "Sent" list.
 */
export async function sendEmail(_: ComposeState, form: FormData): Promise<ComposeState> {
  await requireAdmin();
  const to = parseAddresses(String(form.get("to") ?? ""), "To");
  if ("error" in to) return { error: to.error };
  const cc = parseAddresses(String(form.get("cc") ?? ""), "Cc");
  if ("error" in cc) return { error: cc.error };
  if (!to.list.length) return { error: "Add at least one recipient." };
  if (to.list.length + cc.list.length > MAX_RECIPIENTS) return { error: `Up to ${MAX_RECIPIENTS} recipients per email.` };

  const subject = String(form.get("subject") ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();
  const body = String(form.get("body") ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!subject) return { error: "Add a subject." };
  if (subject.length > 200) return { error: "The subject is too long (200 characters max)." };
  if (!body) return { error: "Write the email first." };
  if (body.length > 20_000) return { error: "The email is too long (20,000 characters max)." };

  // Generous for real use, but stops a runaway loop or a stolen session from spamming people.
  const limit = await rateLimit("compose:admin", 30, 3600);
  if (!limit.ok) return { error: `You've sent a lot of emails in a short time — try again in ${waitText(limit.retryAfterSec)}.` };

  const profile = await getProfile();
  const { html, text } = personalEmail(body, { name: profile.name, role: profile.role, site: "https://sakebul.com" });
  let sent;
  try {
    const via = form.get("via") === "gmail" ? "gmail" : form.get("via") === "domain" ? "domain" : undefined;
    sent = await sendReply({ to: to.list.join(", "), ...(cc.list.length > 0 && { cc: cc.list.join(", ") }), subject, html, text }, via);
  } catch (err) {
    console.error("[compose] send failed", (err as Error).message);
    return { error: `Couldn't send: ${(err as Error).message}` };
  }

  if (db) {
    try {
      await db.insert(schema.sentEmails).values({
        to: to.list.join(", "),
        cc: cc.list.join(", "),
        subject,
        body,
        fromAddress: sent.from,
        emailId: sent.messageId,
      });
    } catch (err) {
      // Already sent — only the copy on the Sent list is missing.
      console.error("[compose] saving the sent copy failed", (err as Error).message);
    }
  }
  revalidatePath("/admin/compose");
  return { ok: true, sentTo: to.list.join(", ") };
}
