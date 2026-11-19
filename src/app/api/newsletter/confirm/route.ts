import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ipFromRequest, rateLimit } from "@/lib/security";
import { isToken } from "@/lib/features/newsletter";

/**
 * Confirm link from older emails (sign-ups used to need email confirmation; new ones are active instantly).
 * Kept so links already sitting in inboxes still work: pending → active → back to the blog with a friendly message.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const go = (ok: boolean) =>
    new Response(null, {
      status: 303,
      headers: { Location: new URL(`/blog?subscribed=${ok ? 1 : 0}`, url).toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });

  const token = url.searchParams.get("token");
  if (!db || !isToken(token)) return go(false);
  const limit = await rateLimit(`newsletter-confirm:${ipFromRequest(req)}`, 30, 600);
  if (!limit.ok) return go(false);

  try {
    const [row] = await db
      .select({ id: schema.subscribers.id, status: schema.subscribers.status })
      .from(schema.subscribers)
      .where(eq(schema.subscribers.token, token))
      .limit(1);
    if (!row || row.status === "unsubscribed") return go(false);
    if (row.status === "pending") {
      await db
        .update(schema.subscribers)
        .set({ status: "active", confirmedAt: new Date() })
        .where(and(eq(schema.subscribers.id, row.id), eq(schema.subscribers.status, "pending")));
    }
    return go(true);
  } catch (err) {
    console.error("[newsletter confirm]", (err as Error).message);
    return go(false);
  }
}
