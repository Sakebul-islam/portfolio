import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { escapeHtml } from "@/lib/mailer";
import { isToken } from "@/lib/features/newsletter";

/** Small standalone pages for newsletter links (confirm / unsubscribe). */
export const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

/** The subscriber a newsletter link's token belongs to. */
export async function findByToken(token: string | null) {
  if (!db || !isToken(token)) return null;
  const [row] = await db
    .select({ id: schema.subscribers.id, email: schema.subscribers.email, status: schema.subscribers.status })
    .from(schema.subscribers)
    .where(eq(schema.subscribers.token, token))
    .limit(1);
  return row ?? null;
}

/** "jane@example.com" → "j•••@example.com" (enough to recognise, not enough to harvest). */
export const mask = (email: string) => {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 1)}${"•".repeat(Math.min(5, Math.max(2, user.length - 1)))}@${domain}`;
};

export function page(title: string, body: string, status = 200) {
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

