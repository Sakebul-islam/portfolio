import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { canSendMail } from "@/lib/mailer";
import { EMAIL_RE, checkLimits, cleanText, ipFromRequest, rateLimit, readJsonBody, waitText } from "@/lib/security";
import { newToken, sendResubscribeEmail } from "@/lib/features/newsletter";

/**
 * Newsletter sign-up. POST { email, hp, source? }.
 * - A new address becomes an active subscriber right away — no confirmation email (owner's choice).
 *   Sign-ups are rate-limited per visitor (5/hour) and site-wide (200/day), and every newsletter email has a
 *   one-click unsubscribe link.
 * - An address that unsubscribed earlier is never re-added just because someone typed it: it gets a
 *   "confirm you want this again" link instead (at most one a day).
 * Every newsletter email carries a one-click unsubscribe link. The answer is the same in every case,
 * so the form never reveals who is (or was) subscribed.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const DONE = { ok: true, message: "You're subscribed — new articles will land in your inbox." };

export async function POST(req: Request) {
  const input = await readJsonBody(req, 4096);
  if (!input.ok) return json({ error: input.error }, input.status);
  const data = input.data;

  // Honeypot: people never fill the hidden field.
  if (typeof data.hp === "string" && data.hp.trim()) return json(DONE);

  const email = cleanText(data.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ error: "Please enter a valid email address." }, 400);
  const source = (typeof data.source === "string" ? data.source : "")
    .toLowerCase()
    .replace(/[^a-z0-9:/_-]/g, "")
    .slice(0, 40);

  const hit = await checkLimits([`subscribe:${ipFromRequest(req)}`, 5, 3600], ["subscribe:global:day", 200, 86_400]);
  if (hit?.which === "own") return json({ error: `Too many attempts — please try again in ${waitText(hit.retryAfterSec)}.` }, 429);
  if (hit) return json({ error: "Sign-ups are busy today — please try again tomorrow." }, 429);

  if (!db) return json({ error: "Email subscriptions aren't available right now — please try again later." }, 503);

  try {
    const [row] = await db.select().from(schema.subscribers).where(eq(schema.subscribers.email, email)).limit(1);
    if (row?.status === "active") return json(DONE); // already subscribed: nothing to change

    if (!row) {
      // A parallel sign-up for the same address may win the race — either way the address ends up active.
      await db.insert(schema.subscribers).values({ email, token: newToken(), status: "active", source, confirmedAt: new Date() }).onConflictDoNothing();
      return json(DONE);
    }

    // Unsubscribed earlier (or waiting for such a confirmation): only the owner of the inbox can re-subscribe.
    if ((await rateLimit(`resubscribe:${email}`, 1, 86_400)).ok && (await canSendMail())) {
      const token = newToken();
      await db
        .update(schema.subscribers)
        .set({ status: "pending", token, ...(source && { source }) })
        .where(and(eq(schema.subscribers.id, row.id), inArray(schema.subscribers.status, ["unsubscribed", "pending"])));
      await sendResubscribeEmail(email, token, new URL(req.url).origin, row.status === "pending");
    }
    return json(DONE);
  } catch (err) {
    console.error("[subscribe]", (err as Error).message);
    return json({ error: "Couldn't sign you up right now — please try again in a few minutes." }, 502);
  }
}
