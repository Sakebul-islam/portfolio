import nodemailer, { type Transporter } from "nodemailer";
import { profile } from "@/lib/data";
import { contactEmailHtml } from "@/lib/email-template";
import { EMAIL_RE, checkLimits, cleanText, ipFromRequest, rateLimit, readJsonBody, waitText } from "@/lib/security";
import { getSetting, getSettings } from "@/lib/settings";
import { isQueryType, queryLabel } from "@/lib/query-types";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";


// Sends contact-form messages to Sakebul's inbox through Gmail SMTP.
// Credentials come from Admin → Settings (falls back to GMAIL_USER / GMAIL_APP_PASSWORD in .env.local).

const LIMITS = { name: 80, email: 120, message: 4000 };


const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

let cached: { id: string; t: Transporter } | null = null;
async function mailer() {
  const s = await getSettings(["email.gmailUser", "email.gmailAppPassword", "email.contactTo", "profile.email"]);
  const user = s["email.gmailUser"];
  const pass = s["email.gmailAppPassword"].replace(/\s+/g, ""); // Google shows it with spaces
  if (!user || !pass) return null;
  const id = `${user}:${pass}`;
  if (cached?.id !== id) cached = { id, t: nodemailer.createTransport({ service: "gmail", auth: { user, pass } }) };
  return { t: cached.t, user, to: s["email.contactTo"] || s["profile.email"] };
}

export async function POST(req: Request) {
  const input = await readJsonBody(req);
  if (!input.ok) return json({ error: input.error }, input.status);
  const data = input.data;

  // Honeypot: real people never fill the hidden "company" field.
  if (typeof data.company === "string" && data.company.trim()) return json({ ok: true });

  const name = cleanText(data.name, LIMITS.name);
  const email = cleanText(data.email, LIMITS.email).toLowerCase();
  const message = cleanText(data.message, LIMITS.message, { multiline: true });
  const type = isQueryType(data.type) ? data.type : "general";
  const typeLabel = queryLabel(type);

  if (!name || !message) return json({ error: "Please add your name and a message." }, 400);
  if (!EMAIL_RE.test(email)) return json({ error: "Please enter a valid email address." }, 400);

  // The admin switch really turns the form off (not just its button).
  if ((await getSetting("feature.contactForm")) === "false") return json({ error: "The contact form is switched off — please email me directly.", fallback: true }, 503);

  const ip = ipFromRequest(req);
  const daily = await rateLimit(`contact:day:${ip}`, 6, 86_400);
  if (!daily.ok) return json({ error: `Too many messages today — please try again in ${waitText(daily.retryAfterSec)}.` }, 429);
  const hit = await checkLimits([`contact:${ip}`, 3, 600], ["contact:global:day", 50, 86_400]);
  if (hit?.which === "own") return json({ error: `Too many messages — please try again in ${waitText(hit.retryAfterSec)}.` }, 429);
  // Over the site-wide daily cap (e.g. a spam wave): still save the message to the Inbox, just skip the email —
  // up to a second, higher cap, so a distributed flood can't fill the database.
  const skipEmail = hit?.which === "shared";
  if (skipEmail && !(await rateLimit("contact:global:saved", 300, 86_400)).ok) {
    return json({ error: "The contact form is busy today — please email me directly.", fallback: true }, 429);
  }

  // 1) Always save to the admin Inbox first, so no message is ever lost.
  let savedId: string | null = null;
  if (db) {
    try {
      const [row] = await db
        .insert(schema.messages)
        .values({ name, email, type, message, ip, userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300) })
        .returning({ id: schema.messages.id });
      savedId = row.id;
    } catch (err) {
      console.error("[contact] save failed", (err as Error).message);
    }
  }

  if (skipEmail) return savedId ? json({ ok: true }) : json({ error: "The contact form is busy today — please email me directly.", fallback: true }, 429);

  // 2) Then notify by email (if Gmail is configured).
  const m = await mailer();
  if (!m) return savedId ? json({ ok: true }) : json({ error: "Email isn't set up yet.", fallback: true }, 503);

  const when = new Date().toLocaleString("en-US", { timeZone: profile.timeZone, dateStyle: "medium", timeStyle: "short" });

  try {
    await m.t.sendMail({
      from: { name: `Portfolio · ${name}`, address: m.user },
      to: m.to,
      replyTo: { name, address: email },
      subject: `${typeLabel} · ${name} — sakebul.com`,
      text: `[${typeLabel}]\n\n${message}\n\n— ${name} <${email}>\nSent from the portfolio contact form · ${when} (Dhaka)`,
      html: contactEmailHtml({ name, email, message, when, site: "sakebul.com", type: typeLabel }),
    });
    if (db && savedId) await db.update(schema.messages).set({ emailed: true }).where(eq(schema.messages.id, savedId)).catch(() => {});
    return json({ ok: true });
  } catch (err) {
    console.error("[contact] send failed", (err as Error).message);
    // Saved in the Inbox already → the visitor's message still reached you.
    return savedId ? json({ ok: true }) : json({ error: "Couldn't send right now.", fallback: true }, 502);
  }
}
