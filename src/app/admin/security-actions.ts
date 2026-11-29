"use server";
import nodemailer from "nodemailer";
import { adminEmail, passwordMatches, requireAdmin, setAdminPassword } from "@/lib/auth";
import { passwordProblem } from "@/lib/password-policy";
import { audit, clientInfo, pause, rateLimit, waitText } from "@/lib/security";
import { getSettings } from "@/lib/settings";
import { registerPasskey, registrationOptions, removePasskey, type PasskeyView } from "@/lib/passkeys";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import {
  confirmTwoFactorSetup,
  disableTwoFactor,
  regenerateRecoveryCodes,
  startTwoFactorSetup,
  twoFactorStatus,
  verifySecondFactor,
} from "@/lib/two-factor";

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
<p>All other devices were signed out. If this wasn't you, sign in and change it again right away, remove any passkey you don't recognise, then use Sign out (it signs out every device).</p></div>`,
      });
    }
  } catch {
    /* email is optional */
  }
  return { ok: true };
}

/* ───────── two-factor sign-in ───────── */

export type TwoFactorState =
  | { ok?: boolean; error?: string; setup?: { secret: string; qrSvg: string }; recoveryCodes?: string[]; disabled?: boolean }
  | undefined;

const TFA_WINDOW = 15 * 60;
const TFA_PER_IP = 8;

async function tfaLimit(ip: string) {
  const limit = await rateLimit(`2fa-manage:${ip}`, TFA_PER_IP, TFA_WINDOW);
  return limit.ok ? null : `Too many attempts. Try again in ${waitText(limit.retryAfterSec)}.`;
}

/** Best-effort security email (same mailbox as the password-change notice). */
async function securityEmail(subject: string, body: string) {
  try {
    const { ip, userAgent } = await clientInfo();
    const s = await getSettings(["email.gmailUser", "email.gmailAppPassword", "email.contactTo", "profile.email"]);
    if (!s["email.gmailUser"] || !s["email.gmailAppPassword"]) return;
    const when = new Date().toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });
    const t = nodemailer.createTransport({ service: "gmail", auth: { user: s["email.gmailUser"], pass: s["email.gmailAppPassword"] } });
    await t.sendMail({
      from: { name: "sakebul.com security", address: s["email.gmailUser"] },
      to: s["email.contactTo"] || s["profile.email"],
      subject,
      html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#111">
<h2 style="margin:0 0 12px">${subject.replace(/^[^A-Za-z]+/, "")}</h2>
<p>${body} — <b>${when}</b> (Dhaka time).</p>
<p style="color:#555;font-size:13px">IP: ${ip.replace(/[^0-9a-fA-F:.]/g, "")}<br/>Device: ${userAgent.replace(/[<>&"]/g, "").slice(0, 160)}</p>
<p>If this wasn't you, sign in, change your password and check Admin → Security right away.</p></div>`,
    });
  } catch {
    /* email is optional */
  }
}

/**
 * Re-authentication for changes that add a way to sign in: a stolen session alone must not be able to plant
 * its own passkey or 2FA secret.
 */
async function confirmPassword(password: unknown, what: string): Promise<string | null> {
  if (await passwordMatches(typeof password === "string" ? password : "")) return null;
  await audit(`${what}_reauth_fail`, false, "wrong password");
  await pause(800);
  return "Your password is incorrect.";
}

/** Step 1 of turning 2FA on (needs the password): a new secret + QR code for the authenticator app. */
export async function startTwoFactor(password: string): Promise<TwoFactorState> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limited = await tfaLimit(ip);
  if (limited) return { error: limited };
  const wrong = await confirmPassword(password, "2fa_setup");
  if (wrong) return { error: wrong };
  try {
    const status = await twoFactorStatus();
    if (status.enabled) return { error: "Two-factor sign-in is already on." };
    return { setup: await startTwoFactorSetup() };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** Step 2: the first code from the app proves it's set up; 2FA turns on and recovery codes are shown once. */
export async function confirmTwoFactor(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limited = await tfaLimit(ip);
  if (limited) return { error: limited };
  try {
    const r = await confirmTwoFactorSetup(String(form.get("code") ?? ""));
    if (!r.ok) {
      await pause(500);
      return { error: r.error };
    }
    await audit("2fa_enabled", true);
    await securityEmail("🔐 Two-factor sign-in turned on", "Two-factor sign-in was turned on for your sakebul.com admin");
    return { ok: true, recoveryCodes: r.recoveryCodes };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** Replaces the recovery codes (old ones stop working). Needs a current authenticator code. */
export async function newRecoveryCodes(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limited = await tfaLimit(ip);
  if (limited) return { error: limited };
  try {
    if ((await verifySecondFactor(String(form.get("code") ?? ""))) !== "totp") {
      await audit("2fa_codes_fail", false, "wrong code");
      await pause(800);
      return { error: "That authenticator code isn't right." };
    }
    const codes = await regenerateRecoveryCodes();
    await audit("2fa_codes_renewed", true);
    return { ok: true, recoveryCodes: codes };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** Turns 2FA off — needs BOTH the password and a current code (or a recovery code). */
export async function turnOffTwoFactor(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limited = await tfaLimit(ip);
  if (limited) return { error: limited };
  try {
    if (!(await passwordMatches(String(form.get("password") ?? "")))) {
      await audit("2fa_disable_fail", false, "wrong password");
      await pause(800);
      return { error: "Your password is incorrect." };
    }
    if (!(await verifySecondFactor(String(form.get("code") ?? "")))) {
      await audit("2fa_disable_fail", false, "wrong code");
      await pause(800);
      return { error: "That code isn't right." };
    }
    await disableTwoFactor();
    await audit("2fa_disabled", true);
    await securityEmail("⚠️ Two-factor sign-in turned off", "Two-factor sign-in was turned off for your sakebul.com admin");
    return { ok: true, disabled: true };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/* ───────── passkeys (fingerprint / face / PIN) ───────── */

export async function passkeyRegisterOptions(password: string): Promise<{ options?: Awaited<ReturnType<typeof registrationOptions>>; error?: string }> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limited = await tfaLimit(ip);
  if (limited) return { error: limited };
  const wrong = await confirmPassword(password, "passkey_add");
  if (wrong) return { error: wrong };
  try {
    return { options: await registrationOptions(await adminEmail()) };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function passkeyRegister(response: RegistrationResponseJSON, name: string): Promise<{ passkey?: PasskeyView; error?: string }> {
  await requireAdmin();
  try {
    if (!response || typeof response !== "object" || typeof response.id !== "string") throw new Error("Bad request.");
    const passkey = await registerPasskey(response, typeof name === "string" ? name : "");
    await audit("passkey_added", true, passkey.name);
    await securityEmail("🔑 New passkey added", `A passkey named "${passkey.name.replace(/[<>&"]/g, "")}" was added to your sakebul.com admin`);
    return { passkey };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function passkeyRemove(id: string): Promise<{ ok?: boolean; error?: string }> {
  await requireAdmin();
  try {
    if (typeof id !== "string" || id.length > 400) throw new Error("Bad request.");
    await removePasskey(id);
    await audit("passkey_removed", true);
    await securityEmail("🔑 Passkey removed", "A passkey was removed from your sakebul.com admin");
    return { ok: true };
  } catch (err) {
    return { error: (err as Error).message };
  }
}
