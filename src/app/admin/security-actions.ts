"use server";
import nodemailer from "nodemailer";
import { passwordMatches, requireAdmin, setAdminPassword } from "@/lib/auth";
import { passwordProblem } from "@/lib/password-policy";
import { audit, clientInfo, pause, rateLimit, waitText } from "@/lib/security";
import { getSettings } from "@/lib/settings";

export type PasswordState = { ok?: boolean; error?: string; field?: "current" | "next" | "confirm" } | undefined;

const WINDOW = 15 * 60;
const PER_IP = 5;

/**
 * Change the admin password.
 * - must be signed in AND know the current password
 * - rate-limited (5 tries / 15 min per IP) with a fixed delay on failure
 * - new password must pass the policy, differ from the current one, and be typed twice
 * - stored as bcrypt (cost 12), encrypted at rest; all other sessions are signed out
 */
export async function changePassword(_: PasswordState, form: FormData): Promise<PasswordState> {
  await requireAdmin();
  const { ip, userAgent } = await clientInfo();

  const limit = await rateLimit(`pw-change:${ip}`, PER_IP, WINDOW);
  if (!limit.ok) {
    await audit("password_change_locked", false);
    return { error: `Too many attempts. Try again in ${waitText(limit.retryAfterSec)}.` };
  }

  // Never trim: spaces can be part of a password.
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const confirm = String(form.get("confirm") ?? "");

  if (!(await passwordMatches(current))) {
    await audit("password_change_fail", false, "wrong current password");
    await pause(800);
    return { error: "Your current password is incorrect.", field: "current" };
  }
  const problem = passwordProblem(next);
  if (problem) return { error: problem, field: "next" };
  if (next !== confirm) return { error: "The new passwords don't match.", field: "confirm" };
  if (await passwordMatches(next)) return { error: "Choose a password different from your current one.", field: "next" };

  try {
    await setAdminPassword(next);
  } catch (err) {
    return { error: (err as Error).message };
  }
  await audit("password_changed", true, "other sessions signed out");

  // Security notice by email (best effort).
  try {
    const s = await getSettings(["email.gmailUser", "email.gmailAppPassword", "email.contactTo", "profile.email"]);
    if (s["email.gmailUser"] && s["email.gmailAppPassword"]) {
      const when = new Date().toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });
      const t = nodemailer.createTransport({ service: "gmail", auth: { user: s["email.gmailUser"], pass: s["email.gmailAppPassword"] } });
      await t.sendMail({
        from: { name: "sakebul.com security", address: s["email.gmailUser"] },
        to: s["email.contactTo"] || s["profile.email"],
        subject: "🔐 Your admin password was changed",
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#111">
<h2 style="margin:0 0 12px">Admin password changed</h2>
<p>Your sakebul.com admin password was changed on <b>${when}</b> (Dhaka time).</p>
<p style="color:#555;font-size:13px">IP: ${ip.replace(/[^0-9a-fA-F:.]/g, "")}<br/>Device: ${userAgent.replace(/[<>&"]/g, "").slice(0, 160)}</p>
<p>All other devices were signed out. If this wasn't you, sign in and change it again right away, and rotate ADMIN_SECRET on your host.</p></div>`,
      });
    }
  } catch {
    /* email is optional */
  }
  return { ok: true };
}
