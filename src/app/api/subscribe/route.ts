import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ipFromRequest, rateLimit, waitText } from "@/lib/security";
import { newToken } from "@/lib/features/newsletter";

/**
 * Newsletter sign-up (single opt-in). POST { email, hp, source? }.
 * The address becomes an active subscriber right away — no confirmation email.
 * Every newsletter email carries a one-click unsubscribe link.
 * The answer is the same whether or not the address was already on the list — it never reveals who subscribed.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const DONE = { ok: true, message: "You're subscribed — new articles will land in your inbox." };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(req: Request) {
  let data: Record<string, unknown>;
  try {
    data = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  // Honeypot: people never fill the hidden field.
  if (typeof data.hp === "string" && data.hp.trim()) return json(DONE);

  const email = String(data.email ?? "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return json({ error: "Please enter a valid email address." }, 400);
  const source = String(data.source ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9:/_-]/g, "")
    .slice(0, 40);

  const ip = ipFromRequest(req);
  const [perIp, daily] = await Promise.all([rateLimit(`subscribe:${ip}`, 5, 3600), rateLimit("subscribe:global:day", 200, 86_400)]);
  if (!perIp.ok) return json({ error: `Too many attempts — please try again in ${waitText(perIp.retryAfterSec)}.` }, 429);
  if (!daily.ok) return json({ error: "Sign-ups are busy today — please try again tomorrow." }, 429);

  if (!db) return json({ error: "Email subscriptions aren't available right now — please try again later." }, 503);

  try {
    const now = new Date();
    const [row] = await db.select().from(schema.subscribers).where(eq(schema.subscribers.email, email)).limit(1);
    if (row?.status === "active") return json(DONE); // already subscribed: nothing to change

    if (!row) {
      // A parallel sign-up for the same address may win the race — either way the address ends up active.
      await db.insert(schema.subscribers).values({ email, token: newToken(), status: "active", source, confirmedAt: now }).onConflictDoNothing();
    } else {
      // Pending from the old confirm-by-email flow, or unsubscribed earlier → active again (fresh unsubscribe token).
      await db
        .update(schema.subscribers)
        .set({ status: "active", token: newToken(), confirmedAt: now, ...(source && { source }) })
        .where(eq(schema.subscribers.id, row.id));
    }
    return json(DONE);
  } catch (err) {
    console.error("[subscribe]", (err as Error).message);
    return json({ error: "Couldn't sign you up right now — please try again in a few minutes." }, 502);
  }
}
