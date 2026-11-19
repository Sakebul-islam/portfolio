import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { getSettings } from "./settings";

/**
 * One Gmail sender for every feature (newsletter, reminders, alerts…).
 * Uses Admin → Settings → Contact form email (Gmail address + app password).
 */
let cached: { id: string; t: Transporter } | null = null;

export async function mailConfig() {
  const s = await getSettings(["email.gmailUser", "email.gmailAppPassword", "email.contactTo", "profile.email", "profile.name", "seo.siteUrl"]);
  return {
    user: s["email.gmailUser"],
    pass: s["email.gmailAppPassword"],
    owner: s["email.contactTo"] || s["profile.email"],
    name: s["profile.name"] || "Sakebul Islam",
    site: (s["seo.siteUrl"] || "https://sakebul.com").replace(/\/$/, ""),
  };
}

export async function canSendMail() {
  const c = await mailConfig();
  return Boolean(c.user && c.pass);
}

export async function sendMail(opts: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  replyTo?: string;
  headers?: Record<string, string>;
}) {
  const c = await mailConfig();
  if (!c.user || !c.pass) throw new Error("Gmail isn't set up (Admin → Settings → Contact form email).");
  const id = `${c.user}:${c.pass.length}`;
  if (cached?.id !== id) cached = { id, t: nodemailer.createTransport({ service: "gmail", auth: { user: c.user, pass: c.pass } }) };
  await cached.t.sendMail({
    from: { name: opts.fromName ?? c.name, address: c.user },
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    replyTo: opts.replyTo,
    headers: opts.headers,
  });
}

/** Email to the site owner (you). */
export async function notifyOwner(subject: string, html: string) {
  const c = await mailConfig();
  if (!c.user || !c.pass || !c.owner) return false;
  await sendMail({ to: c.owner, subject, html: emailShell(subject, html), fromName: "sakebul.com" });
  return true;
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Simple, email-client-safe wrapper (light background, works in Gmail/Outlook). */
export function emailShell(title: string, body: string, footer = "") {
  return `<!doctype html><html><body style="margin:0;background:#f4f3ee;padding:24px 12px;font-family:Inter,Segoe UI,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e7e5dc">
<tr><td style="background:#0a0a0b;padding:18px 24px"><span style="display:inline-block;background:#d4ff3f;color:#0a0a0b;font-weight:800;border-radius:8px;padding:4px 8px;font-size:14px">SI</span>
<span style="color:#f4f3ee;font-size:14px;margin-left:8px;vertical-align:middle">sakebul.com</span></td></tr>
<tr><td style="padding:28px 24px"><h1 style="margin:0 0 16px;font-size:22px;line-height:1.25">${escapeHtml(title)}</h1>${body}</td></tr>
${footer ? `<tr><td style="padding:16px 24px;border-top:1px solid #eee;color:#777;font-size:12px">${footer}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}
