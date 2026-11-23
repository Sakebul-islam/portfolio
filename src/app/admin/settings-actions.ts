"use server";
import { eq, inArray } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { after } from "next/server";
import { announcePages } from "@/lib/indexnow";
import nodemailer from "nodemailer";
import { aiErrorMessage, generateGemini } from "@/lib/gemini";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/security";
import { SETTINGS, SETTINGS_BY_KEY, type SettingDef } from "@/lib/settings-registry";
import { SETTINGS_TAG, clearSettingsMemo, encrypt, getSettings } from "@/lib/settings";
import { creds as cloudinaryCreds } from "@/lib/cloudinary";

export type SettingsState = { ok?: boolean; error?: string; message?: string } | undefined;

function validate(def: SettingDef, raw: string): string {
  const v = raw.trim();
  if (def.type === "toggle") return v === "on" || v === "true" ? "true" : "false";
  if (!v) return "";
  if (v.length > (def.max ?? 2000)) throw new Error(`${def.label} is too long.`);
  if (def.key === "seo.googleServiceAccount") {
    let j: { type?: string; client_email?: string; private_key?: string };
    try {
      j = JSON.parse(v);
    } catch {
      throw new Error("That isn't a service account key — paste the whole .json file.");
    }
    if (j.type !== "service_account" || !j.client_email || !j.private_key?.includes("PRIVATE KEY")) throw new Error("That isn't a service account key — paste the whole .json file.");
  }
  if (def.type === "url") {
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      throw new Error(`${def.label} must be a full https:// link.`);
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error(`${def.label} must be an http(s) link.`);
  }
  if (def.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) throw new Error(`${def.label} must be a valid email.`);
  if (def.key === "social.other") {
    const bad = v.split(/[\s,]+/).filter(Boolean).find((u) => !/^https:\/\/[^\s]+$/.test(u));
    if (bad) throw new Error(`Other profile links: “${bad.slice(0, 60)}” must be a full https:// link.`);
  }
  return v;
}

/** Saves one section of the Settings page. Empty secret fields mean "keep the current value". */
export async function saveSettings(_: SettingsState, form: FormData): Promise<SettingsState> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  const group = String(form.get("_group") ?? "");
  const defs = SETTINGS.filter((d) => d.group === group);
  if (!defs.length) return { error: "Unknown settings section." };

  const changed: string[] = [];
  try {
    for (const def of defs) {
      const raw = def.type === "toggle" ? (form.get(def.key) ? "on" : "off") : String(form.get(def.key) ?? "");
      if (def.secret && !raw.trim()) continue; // untouched secret
      const value = validate(def, raw);
      if (!def.secret && value === "" && def.type !== "toggle") {
        // Cleared a plain field → remove the override (falls back to .env / default).
        await db.delete(schema.settings).where(eq(schema.settings.key, def.key));
      } else {
        const stored = def.secret ? encrypt(value) : value;
        await db
          .insert(schema.settings)
          .values({ key: def.key, value: stored, encrypted: Boolean(def.secret), updatedAt: new Date() })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value: stored, encrypted: Boolean(def.secret), updatedAt: new Date() } });
      }
      changed.push(def.key);
    }
  } catch (err) {
    // Logged (the reason only, never a value) so a failed save can be looked into later.
    await audit("settings_failed", false, `${group}: ${(err as Error).message}`.slice(0, 300));
    return { error: (err as Error).message };
  }

  clearSettingsMemo();
  updateTag(SETTINGS_TAG);
  revalidatePath("/admin/settings"); // refresh the "Saved here / From .env" badges
  // Profile, links, availability or SEO text are shown on the public pages → tell search engines.
  if (["profile", "social", "status", "seo"].includes(group)) after(() => announcePages(["/", "/experience", "/contact"]).catch(() => {}));
  await audit("settings_saved", true, `${group}: ${changed.filter((k) => SETTINGS_BY_KEY[k]?.secret).length ? "incl. secrets" : changed.join(", ")}`.slice(0, 300));
  return { ok: true, message: "Saved" };
}

/** Removes saved values for a section so they fall back to .env / defaults. */
export async function resetSettings(group: string): Promise<SettingsState> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  const keys = SETTINGS.filter((d) => d.group === group).map((d) => d.key);
  if (!keys.length) return { error: "Unknown section." };
  await db.delete(schema.settings).where(inArray(schema.settings.key, keys));
  clearSettingsMemo();
  updateTag(SETTINGS_TAG);
  revalidatePath("/admin/settings");
  await audit("settings_reset", true, group);
  return { ok: true, message: "Reset to .env / defaults" };
}

/** Live connection checks for the integration sections. */
export async function testIntegration(group: "ai" | "email" | "media"): Promise<SettingsState> {
  await requireAdmin();
  try {
    if (group === "ai") {
      const s = await getSettings(["ai.geminiKey", "ai.model"]);
      if (!s["ai.geminiKey"]) return { error: "No Gemini API key set." };
      // Same model order and fallbacks the chat uses.
      const started = Date.now();
      try {
        const { text, model } = await generateGemini({
          apiKey: s["ai.geminiKey"],
          contents: "Reply with exactly: OK",
          config: { maxOutputTokens: 10 },
          firstTokenMs: 8_000,
          totalMs: 15_000,
        });
        const note = s["ai.model"] && model !== s["ai.model"] ? ` (${s["ai.model"]} was unavailable, so it fell back)` : "";
        return { ok: true, message: `Gemini works — “${text.trim().slice(0, 20)}” from ${model} in ${((Date.now() - started) / 1000).toFixed(1)} s${note}` };
      } catch (err) {
        return { error: aiErrorMessage(err) };
      }
    }
    if (group === "email") {
      const s = await getSettings(["email.gmailUser", "email.gmailAppPassword", "email.smtpHost", "email.smtpPort", "email.smtpUser", "email.smtpPassword"]);
      const hasDomain = Boolean(s["email.smtpHost"] && s["email.smtpUser"] && s["email.smtpPassword"]);
      if (!hasDomain && (!s["email.gmailUser"] || !s["email.gmailAppPassword"])) return { error: "Gmail address and app password are required." };
      const done: string[] = [];
      // Each check logs in to the SMTP server without sending anything.
      if (s["email.gmailUser"] && s["email.gmailAppPassword"]) {
        await nodemailer
          .createTransport({ service: "gmail", auth: { user: s["email.gmailUser"], pass: s["email.gmailAppPassword"].replace(/\s+/g, "") } })
          .verify();
        done.push(`Gmail as ${s["email.gmailUser"]}`);
      }
      if (hasDomain) {
        const port = Number(s["email.smtpPort"]) || 465;
        try {
          await nodemailer
            .createTransport({ host: s["email.smtpHost"], port, secure: port === 465, auth: { user: s["email.smtpUser"], pass: s["email.smtpPassword"].replace(/\s+/g, "") } })
            .verify();
        } catch (err) {
          return { error: `${done.length ? `Signed in to ${done.join(", ")}, but the` : "The"} domain mailbox login failed: ${(err as Error).message}` };
        }
        done.push(`${s["email.smtpUser"]} (${s["email.smtpHost"]})`);
      }
      return { ok: true, message: `Signed in to ${done.join(" and ")}` };
    }
    if (group === "media") {
      const c = await cloudinaryCreds();
      if (!c) return { error: "Cloud name, API key and API secret are all required." };
      const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/ping`, {
        headers: { Authorization: `Basic ${Buffer.from(`${c.apiKey}:${c.secret}`).toString("base64")}` },
      });
      if (!res.ok) return { error: `Cloudinary rejected the credentials (HTTP ${res.status}).` };
      return { ok: true, message: `Connected to Cloudinary cloud “${c.cloud}”` };
    }
    return { error: "Unknown integration." };
  } catch (err) {
    const msg = (err as Error).message ?? "Failed";
    return { error: msg.length > 220 ? `${msg.slice(0, 220)}…` : msg };
  }
}
