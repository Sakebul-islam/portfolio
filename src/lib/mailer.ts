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
  cc?: string;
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
  return cached.t.sendMail({
    from: { name: opts.fromName ?? c.name, address: c.user },
    to: opts.to,
    ...(opts.cc && { cc: opts.cc }),
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    replyTo: opts.replyTo,
    headers: opts.headers,
  });
}

/* ───────── personal email (inbox replies, Admin → Send email) ───────── */

/** What goes in the email signature; links that are empty are left out. */
export type EmailSignature = {
  name: string;
  phone?: string;
  resume?: string;
  portfolio?: string;
  linkedin?: string;
  github?: string;
};

/** The signature lines: a "-- " separator, sign-off, name, phone, then labelled links (like a Gmail signature). */
function signatureParts(sig: EmailSignature) {
  const phone = sig.phone?.replace(/[^\d+]/g, "") ?? "";
  const all: [label: string, text: string, href: string | undefined][] = [
    ["My Resume", "Resume", sig.resume],
    ["My Portfolio", "Portfolio", sig.portfolio],
    ["LinkedIn Portfolio", "LinkedIn", sig.linkedin],
    ["Github Profile", "Github", sig.github],
  ];
  const links = all.filter((l): l is [string, string, string] => Boolean(l[2] && /^https?:\/\//.test(l[2])));
  const head = ["Sincerely,", sig.name, ...(phone ? [`Phone: ${phone}`] : [])];
  const html =
    `-- <br>${head.map(escapeHtml).join("<br>")}` +
    (links.length
      ? `<br><br>${links.map(([label, text, href]) => `${escapeHtml(label)}: <a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`).join("<br>")}`
      : "");
  const text = `-- \n${head.join("\n")}${links.length ? `\n\n${links.map(([label, , href]) => `${label}: ${href}`).join("\n")}` : ""}`;
  return { html, text };
}

/**
 * A plain personal email, the way Gmail would send it: your paragraphs, your signature, and (for replies)
 * the message you're answering quoted below. Returns both the HTML and the plain-text version.
 */
export function personalEmail(body: string, sig: EmailSignature, quoted?: { name: string; when: string; text: string }) {
  const paras = body
    .split(/\n{2,}/)
    .map((p) => `<div>${escapeHtml(p).replace(/\n/g, "<br>")}</div><div><br></div>`)
    .join("");
  const signature = signatureParts(sig);
  const quote = quoted
    ? `<br><div>On ${escapeHtml(quoted.when)}, ${escapeHtml(quoted.name)} wrote:</div>
<blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex;white-space:pre-wrap">${escapeHtml(quoted.text)}</blockquote>`
    : "";
  const html = `<!doctype html><html><body>
<div dir="ltr">${paras}<div>${signature.html}</div></div>
${quote}
</body></html>`;
  const quotedText = quoted ? `\n\nOn ${quoted.when}, ${quoted.name} wrote:\n> ${quoted.text.split("\n").join("\n> ")}` : "";
  const text = `${body}\n\n${signature.text}${quotedText}`;
  return { html, text };
}

/** The signature for emails you send from the admin, filled from your public profile settings. */
export function signatureFromProfile(profile: { name: string; phone: string; resume: string; socials: { label: string; href: string }[] }): EmailSignature {
  const social = (label: string) => profile.socials.find((s) => s.label === label)?.href;
  return {
    name: profile.name,
    phone: profile.phone,
    resume: profile.resume,
    portfolio: "https://sakebul.com",
    linkedin: social("LinkedIn"),
    github: social("GitHub"),
  };
}

export type SenderVia = "domain" | "gmail";
export type MailSender = { via: SenderVia; from: string; replyTo?: string };
export type ReplySender = MailSender | null;

let replyCached: { id: string; t: Transporter } | null = null;

/**
 * Every address you can send as, best first: the domain mailbox (Settings → Email → Domain SMTP, e.g. Zoho
 * Mail) when its login is saved, then Gmail. When the domain mailbox isn't set up yet, Gmail mail carries the
 * domain address as reply-to, so answers still reach it.
 */
export async function mailSenders(): Promise<MailSender[]> {
  const s = await getSettings(["email.replyFrom", "email.smtpHost", "email.smtpUser", "email.smtpPassword", "email.gmailUser", "email.gmailAppPassword"]);
  const domainFrom = s["email.replyFrom"] || s["email.smtpUser"];
  const hasDomain = Boolean(s["email.smtpHost"] && s["email.smtpUser"] && s["email.smtpPassword"]);
  const out: MailSender[] = [];
  if (hasDomain) out.push({ via: "domain", from: domainFrom });
  if (s["email.gmailUser"] && s["email.gmailAppPassword"])
    out.push({ via: "gmail", from: s["email.gmailUser"], ...(!hasDomain && domainFrom && domainFrom !== s["email.gmailUser"] && { replyTo: domainFrom }) });
  return out;
}

/** The default sender (domain mailbox if set up, else Gmail), or null when no email is configured. */
export async function replySender(): Promise<ReplySender> {
  return (await mailSenders())[0] ?? null;
}

/**
 * Sends an email as you (inbox replies and Admin → Send email), from the address you picked (`via`) or the
 * default one. Returns the address it went from and its Message-ID (for threading later replies).
 */
export async function sendReply(
  opts: { to: string; cc?: string; subject: string; html: string; text: string; headers?: Record<string, string> },
  via?: SenderVia,
) {
  const senders = await mailSenders();
  const sender = (via && senders.find((x) => x.via === via)) || senders[0];
  if (!sender) throw new Error("Email isn't set up — add Gmail or your domain mailbox in Admin → Settings → Email.");
  if (via && sender.via !== via) throw new Error(via === "domain" ? "Your domain mailbox isn't set up (Settings → Email)." : "Gmail isn't set up (Settings → Email).");
  const { name } = await mailConfig();
  if (sender.via === "gmail") {
    const info = await sendMail({ ...opts, fromName: name, replyTo: sender.replyTo });
    return { from: sender.from, via: sender.via, messageId: info.messageId ?? "" };
  }
  const s = await getSettings(["email.smtpHost", "email.smtpPort", "email.smtpUser", "email.smtpPassword"]);
  const port = Number(s["email.smtpPort"]) || 465;
  const id = `${s["email.smtpHost"]}:${port}:${s["email.smtpUser"]}:${s["email.smtpPassword"].length}`;
  if (replyCached?.id !== id)
    replyCached = {
      id,
      t: nodemailer.createTransport({ host: s["email.smtpHost"], port, secure: port === 465, auth: { user: s["email.smtpUser"], pass: s["email.smtpPassword"].replace(/\s+/g, "") } }),
    };
  const info = await replyCached.t.sendMail({
    from: { name, address: sender.from },
    to: opts.to,
    ...(opts.cc && { cc: opts.cc }),
    subject: opts.subject,
    html: opts.html,
    text: opts.text,
    headers: opts.headers,
  });
  return { from: sender.from, via: sender.via, messageId: info.messageId ?? "" };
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
