import { db, schema } from "@/db";
import { escapeHtml, mailConfig, notifyOwner } from "@/lib/mailer";
import { ipFromRequest, rateLimit, waitText } from "@/lib/security";

/**
 * Public testimonial form (/testimonial). Saves as "pending" — nothing is shown on the site until approved
 * in Admin → Testimonials. The email is optional and private.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const oneLine = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TEXT_MIN = 40;
const TEXT_MAX = 800;

export async function POST(req: Request) {
  let data: Record<string, unknown>;
  try {
    data = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  // Honeypot: people never fill the hidden field.
  if (typeof data.website === "string" && data.website.trim()) return json({ ok: true });

  const name = oneLine(data.name, 80);
  const role = oneLine(data.role, 80);
  const company = oneLine(data.company, 80);
  const email = oneLine(data.email, 254).toLowerCase();
  const text = String(data.text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const rating = Number(data.rating);

  if (name.length < 2) return json({ error: "Please add your name." }, 400);
  if (text.length < TEXT_MIN) return json({ error: `Please write at least ${TEXT_MIN} characters.` }, 400);
  if (text.length > TEXT_MAX) return json({ error: `Please keep it under ${TEXT_MAX} characters.` }, 400);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: "Please pick a rating from 1 to 5 stars." }, 400);
  if (email && !EMAIL.test(email)) return json({ error: "That email doesn't look right (it's optional — you can leave it empty)." }, 400);
  if (data.consent !== true) return json({ error: "Please tick the box so I can show it on the site." }, 400);

  const ip = ipFromRequest(req);
  const [perIp, daily] = await Promise.all([rateLimit(`testimonial:${ip}`, 3, 3600), rateLimit("testimonial:global:day", 50, 86_400)]);
  if (!perIp.ok) return json({ error: `Too many submissions — please try again in ${waitText(perIp.retryAfterSec)}.` }, 429);
  if (!daily.ok) return json({ error: "The form is busy today — please try again tomorrow." }, 429);

  if (!db) return json({ error: "Testimonials can't be saved right now — please try again later." }, 503);
  try {
    await db.insert(schema.testimonials).values({ name, role, company, email, text, rating, status: "pending" });
  } catch (err) {
    console.error("[testimonials] save failed", (err as Error).message);
    return json({ error: "Couldn't save it right now — please try again in a few minutes." }, 502);
  }

  // Let the owner know (best effort — the testimonial is already saved).
  try {
    const { site } = await mailConfig();
    const who = [role, company].filter(Boolean).join(" · ");
    await notifyOwner(
      `New testimonial from ${name}`,
      `<p style="margin:0 0 6px;font-size:15px"><strong>${escapeHtml(name)}</strong>${who ? ` — ${escapeHtml(who)}` : ""}</p>
<p style="margin:0 0 14px;color:#b58900;font-size:16px;letter-spacing:2px">${"★".repeat(rating)}<span style="color:#ccc">${"★".repeat(5 - rating)}</span></p>
<blockquote style="margin:0 0 18px;padding:12px 16px;border-left:3px solid #d4ff3f;background:#fafaf7;color:#333;font-size:15px;line-height:1.6;white-space:pre-wrap">${escapeHtml(text)}</blockquote>
${email ? `<p style="margin:0 0 18px;font-size:13px;color:#777">Email (private): ${escapeHtml(email)}</p>` : ""}
<p style="margin:0"><a href="${escapeHtml(`${site}/admin/testimonials`)}" style="display:inline-block;background:#0a0a0b;color:#f4f3ee;text-decoration:none;border-radius:10px;padding:10px 16px;font-size:14px">Review in admin →</a></p>`,
    );
  } catch (err) {
    console.warn("[testimonials] notify failed", (err as Error).message);
  }
  return json({ ok: true });
}
