import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { escapeHtml } from "@/lib/mailer";
import { ipFromRequest, rateLimit } from "@/lib/security";
import { isToken } from "@/lib/features/newsletter";

/**
 * Unsubscribe link (every newsletter email has it in the footer and in the List-Unsubscribe header).
 *
 * - GET shows a tiny "Unsubscribe?" page with one button. It never unsubscribes by itself, because
 *   corporate link scanners open every link in an email — that would silently drop real readers.
 * - POST does it: the button above (→ redirect to /blog?unsubscribed=1), or RFC 8058 one-click
 *   from Gmail / Apple Mail (body "List-Unsubscribe=One-Click" → plain 200).
 */
const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

async function findByToken(token: string | null) {
  if (!db || !isToken(token)) return null;
  const [row] = await db
    .select({ id: schema.subscribers.id, email: schema.subscribers.email, status: schema.subscribers.status })
    .from(schema.subscribers)
    .where(eq(schema.subscribers.token, token))
    .limit(1);
  return row ?? null;
}

/** "jane@example.com" → "j•••@example.com" (enough to recognise, not enough to harvest). */
const mask = (email: string) => {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 1)}${"•".repeat(Math.min(5, Math.max(2, user.length - 1)))}@${domain}`;
};

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:#0a0a0b;color:#f4f3ee;font:16px/1.6 Inter,"Segoe UI",system-ui,sans-serif}
main{width:100%;max-width:440px;border:1px solid rgba(244,243,238,.12);background:#111113;border-radius:18px;padding:32px}
.mark{display:inline-block;background:#d4ff3f;color:#0a0a0b;font-weight:800;border-radius:8px;padding:3px 8px;font-size:13px}
h1{margin:20px 0 8px;font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-.01em}p{margin:0 0 20px;color:#a1a1aa}
strong{color:#f4f3ee;font-weight:500}button,a.btn{display:inline-flex;align-items:center;justify-content:center;height:44px;padding:0 20px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
button{border:0;background:#d4ff3f;color:#0a0a0b}a.btn{border:1px solid rgba(244,243,238,.16);color:#f4f3ee;margin-left:8px}
button:focus-visible,a:focus-visible{outline:2px solid #d4ff3f;outline-offset:3px}
</style></head><body><main><span class="mark">SI</span>${body}</main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...noStore } });
}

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
