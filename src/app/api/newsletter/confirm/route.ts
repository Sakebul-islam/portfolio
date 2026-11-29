import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { escapeHtml } from "@/lib/mailer";
import { ipFromRequest, rateLimit } from "@/lib/security";
import { findByToken, mask, noStore, page } from "@/lib/newsletter-page";

/**
 * Confirmation link from the "confirm your subscription" email (double opt-in).
 *
 * - GET shows a small "Confirm?" page with one button. It never subscribes by itself, because corporate
 *   link scanners open every link in an email — that would subscribe people who never asked.
 * - POST (the button) turns pending → active and goes back to the blog with a friendly message.
 */
const invalid = () =>
  page(
    "Link not valid",
    `<h1>This link isn't valid</h1><p>It may be incomplete or out of date. You can subscribe again from the blog.</p><a class="btn" style="margin:0" href="/blog">Go to the blog</a>`,
    404,
  );

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const limited = !(await rateLimit(`newsletter-confirm-view:${ipFromRequest(req)}`, 60, 600)).ok;
  const row = limited ? null : await findByToken(token).catch(() => null);
  if (!row || row.status === "unsubscribed") return invalid();
  if (row.status === "active") {
    return page(
      "Already subscribed",
      `<h1>You're already subscribed</h1><p><strong>${escapeHtml(mask(row.email))}</strong> gets an email for each new post.</p><a class="btn" style="margin:0" href="/blog">Go to the blog</a>`,
    );
  }
  const action = `/api/newsletter/confirm?token=${encodeURIComponent(token!)}`;
  return page(
    "Confirm your subscription",
    `<h1>Confirm your subscription?</h1><p><strong>${escapeHtml(mask(row.email))}</strong> will get one email for each new article. You can unsubscribe anytime.</p>
<form method="post" action="${escapeHtml(action)}"><button type="submit" autofocus>Yes, subscribe me</button><a class="btn" href="/blog">No thanks</a></form>`,
  );
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const go = (ok: boolean) =>
    new Response(null, { status: 303, headers: { Location: new URL(`/blog?subscribed=${ok ? 1 : 0}`, url).toString(), ...noStore } });
  const limit = await rateLimit(`newsletter-confirm:${ipFromRequest(req)}`, 30, 600);
  if (!limit.ok) return go(false);
  try {
    const row = await findByToken(url.searchParams.get("token"));
    if (!row || !db || row.status === "unsubscribed") return go(false);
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
