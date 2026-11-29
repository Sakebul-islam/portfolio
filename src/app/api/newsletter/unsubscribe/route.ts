import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { escapeHtml } from "@/lib/mailer";
import { ipFromRequest, rateLimit } from "@/lib/security";
import { findByToken, mask, noStore, page } from "@/lib/newsletter-page";

/**
 * Unsubscribe link (every newsletter email has it in the footer and in the List-Unsubscribe header).
 *
 * - GET shows a tiny "Unsubscribe?" page with one button. It never unsubscribes by itself, because
 *   corporate link scanners open every link in an email — that would silently drop real readers.
 * - POST does it: the button above (→ redirect to /blog?unsubscribed=1), or RFC 8058 one-click
 *   from Gmail / Apple Mail (body "List-Unsubscribe=One-Click" → plain 200).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  // Same per-visitor limit as the POST — no guessing tokens at speed.
  const limited = !(await rateLimit(`newsletter-unsub-view:${ipFromRequest(req)}`, 60, 600)).ok;
  const row = limited ? null : await findByToken(token).catch(() => null);
  if (!row) {
    return page(
      "Link not valid",
      `<h1>This link isn't valid</h1><p>It may be incomplete or out of date. If you keep getting emails you don't want, reply to one and I'll remove you by hand.</p><a class="btn" style="margin:0" href="/blog">Go to the blog</a>`,
      404,
    );
  }
  if (row.status === "unsubscribed") {
    return page("Already unsubscribed", `<h1>You're already unsubscribed</h1><p><strong>${escapeHtml(mask(row.email))}</strong> won't get any more emails.</p><a class="btn" style="margin:0" href="/blog">Go to the blog</a>`);
  }
  const action = `/api/newsletter/unsubscribe?token=${encodeURIComponent(token!)}`;
  return page(
    "Unsubscribe",
    `<h1>Unsubscribe from new articles?</h1><p><strong>${escapeHtml(mask(row.email))}</strong> will stop getting an email for each new post. You can subscribe again anytime.</p>
<form method="post" action="${escapeHtml(action)}"><input type="hidden" name="confirm" value="1"><button type="submit" autofocus>Unsubscribe</button><a class="btn" href="/blog">Keep me subscribed</a></form>`,
  );
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  let body = "";
  try {
    body = (await req.text()).slice(0, 2000);
  } catch {}
  const form = new URLSearchParams(body);
  const oneClick = form.get("List-Unsubscribe") === "One-Click";
  const token = url.searchParams.get("token") ?? form.get("token");

  const limit = await rateLimit(`newsletter-unsub:${ipFromRequest(req)}`, 30, 600);
  if (!limit.ok) return new Response("Too many requests", { status: 429, headers: noStore });

  let ok = false;
  try {
    const row = await findByToken(token);
    if (row && db) {
      if (row.status !== "unsubscribed") await db.update(schema.subscribers).set({ status: "unsubscribed" }).where(eq(schema.subscribers.id, row.id));
      ok = true;
    }
  } catch (err) {
    console.error("[newsletter unsubscribe]", (err as Error).message);
    return new Response("Something went wrong — please try again.", { status: 500, headers: noStore });
  }

  if (oneClick) return new Response(ok ? "Unsubscribed" : "Unknown link", { status: ok ? 200 : 404, headers: noStore });
  if (!ok) return page("Link not valid", `<h1>This link isn't valid</h1><p>It may be incomplete or out of date.</p><a class="btn" style="margin:0" href="/blog">Go to the blog</a>`, 404);
  return new Response(null, { status: 303, headers: { Location: new URL("/blog?unsubscribed=1", url).toString(), ...noStore } });
}
