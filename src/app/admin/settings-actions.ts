"use server";
import { eq, inArray } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import nodemailer from "nodemailer";
import { GoogleGenAI } from "@google/genai";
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
  if (v.length > 2000) throw new Error(`${def.label} is too long.`);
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
    return { error: (err as Error).message };
  }

  clearSettingsMemo();
  updateTag(SETTINGS_TAG);
  revalidatePath("/admin/settings"); // refresh the "Saved here / From .env" badges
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
      const ai = new GoogleGenAI({ apiKey: s["ai.geminiKey"] });
      // Same fallback order the chat uses — quota is counted per model.
      const models = [...new Set([s["ai.model"], "gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash", "gemini-3.5-flash-lite"])].filter(Boolean);
      const failed: string[] = [];
      for (const model of models) {
        try {
          const res = await ai.models.generateContent({ model, contents: "Reply with exactly: OK", config: { abortSignal: AbortSignal.timeout(20_000), maxOutputTokens: 10 } });
          const note = failed.length ? ` (${failed.join(", ")} unavailable — the chat falls back automatically)` : "";
          return { ok: true, message: `Gemini works — “${(res.text ?? "").trim().slice(0, 20)}” from ${model}${note}` };
        } catch (err) {
          const status = (err as { status?: number }).status;
          failed.push(`${model}: ${status === 429 ? "quota used up" : status ?? "error"}`);
          if (status === 400 || status === 401 || status === 403) return { error: "Gemini rejected the API key — check it in AI Studio." };
        }
      }
      return { error: `No Gemini model is available right now — ${failed.join("; ")}. Free-tier quota resets daily; or enable billing in AI Studio.` };
    }
    if (group === "email") {
      const s = await getSettings(["email.gmailUser", "email.gmailAppPassword"]);
      if (!s["email.gmailUser"] || !s["email.gmailAppPassword"]) return { error: "Gmail address and app password are required." };
      const t = nodemailer.createTransport({
        service: "gmail",
        auth: { user: s["email.gmailUser"], pass: s["email.gmailAppPassword"].replace(/\s+/g, "") },
      });
      await t.verify(); // logs in to Gmail SMTP without sending anything
      return { ok: true, message: `Signed in to Gmail as ${s["email.gmailUser"]}` };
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
