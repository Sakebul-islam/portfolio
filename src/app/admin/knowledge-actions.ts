"use server";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { audit, clientInfo, rateLimit, waitText } from "@/lib/security";
import { clearSettingsMemo } from "@/lib/settings";
import { collectGithubKnowledge } from "@/lib/github-knowledge";

async function put(key: string, value: string) {
  if (!db) throw new Error("Database not connected.");
  await db
    .insert(schema.settings)
    .values({ key, value, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
}

export type KnowledgeState = { ok?: boolean; error?: string } | undefined;

/** Saves the free-form "About me" notes the AI uses as its most trusted source. */
export async function saveKnowledge(_: KnowledgeState, form: FormData): Promise<KnowledgeState> {
  await requireAdmin();
  // Keep TODO lines out of what the AI sees, but let the admin keep them as reminders.
  const text = String(form.get("knowledge") ?? "").replace(/\r\n/g, "\n").trim();
  if (text.length > 30_000) return { error: "Please keep it under 30,000 characters." };
  try {
    await put("ai.knowledge", text);
  } catch (err) {
    return { error: (err as Error).message };
  }
  clearSettingsMemo();
  revalidatePath("/admin/knowledge");
  await audit("knowledge_saved", true, `${text.length} chars`);
  return { ok: true };
}

/** Re-collects public GitHub data (repos, languages, README summaries — secrets stripped). */
export async function refreshGithub(): Promise<{ ok?: boolean; error?: string; repos?: number; readmes?: number }> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limit = await rateLimit(`github-refresh:${ip}`, 5, 3600);
  if (!limit.ok) return { error: `Please wait ${waitText(limit.retryAfterSec)} before refreshing again.` };
  try {
    const { text, repos, readmes } = await collectGithubKnowledge();
    await put("ai.github", text);
    await put("ai.githubAt", new Date().toISOString().slice(0, 10));
    clearSettingsMemo();
    revalidatePath("/admin/knowledge");
    await audit("github_refreshed", true, `${repos} repos`);
    return { ok: true, repos, readmes };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/* ───────── Web sources (public pages about you) ───────── */

import { GoogleGenAI } from "@google/genai";
import { getSetting, getSettings } from "@/lib/settings";
import { SourceError, fetchPublicText } from "@/lib/web-source";

export type WebSource = { url: string; label: string; summary: string; fetchedAt: string; ai: boolean };
const MAX_SOURCES = 15;

async function readSources(): Promise<WebSource[]> {
  try {
    const v = (await getSettings(["ai.sources"]))["ai.sources"];
    const arr = JSON.parse(v || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/** Summarises a page into first-person facts about Sakebul (no invention). Falls back to a trimmed excerpt if AI is unavailable. */
async function summarise(page: { url: string; title: string; description: string; body: string }): Promise<{ summary: string; ai: boolean }> {
  const fallback = [page.title, page.description, page.body.slice(0, 3500)].filter(Boolean).join("\n").trim();
  const key = await getSetting("ai.geminiKey");
  if (!key) return { summary: fallback, ai: false };
  const ai = new GoogleGenAI({ apiKey: key });
  const models = [...new Set([await getSetting("ai.model"), "gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash"])].filter(Boolean);
  for (const model of models) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: `PAGE: ${page.url}\nTITLE: ${page.title}\nDESCRIPTION: ${page.description}\n\nTEXT:\n${page.body}`,
        config: { abortSignal: AbortSignal.timeout(20_000),
          temperature: 0.2,
          maxOutputTokens: 2048,
          systemInstruction:
            "Extract only facts about Sakebul Islam (a web developer from Bangladesh) from this web page: role, work, projects/products, skills, achievements, numbers, links, education, interests. Write them as short plain-text lines, one fact per line, in first person (\"I …\"). Do not invent anything. Ignore navigation, ads, cookie banners and content about other people. If the page has nothing about him, reply exactly: NOTHING_RELEVANT",
        },
      });
      const text = (res.text ?? "").trim();
      if (text === "NOTHING_RELEVANT") throw new SourceError("That page doesn't seem to contain information about you.");
      if (text) return { summary: text.slice(0, 6000), ai: true };
    } catch (err) {
      if (err instanceof SourceError) throw err;
      const status = (err as { status?: number }).status;
      if (status && ![404, 429, 500, 503].includes(status)) break;
    }
  }
  return { summary: fallback, ai: false }; // AI busy/out of quota → keep the raw excerpt
}

async function saveSources(list: WebSource[]) {
  await put("ai.sources", JSON.stringify(list.slice(0, MAX_SOURCES)));
  clearSettingsMemo();
  revalidatePath("/admin/knowledge");
}

async function guard() {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limit = await rateLimit(`web-source:${ip}`, 20, 3600);
  if (!limit.ok) throw new SourceError(`Please wait ${waitText(limit.retryAfterSec)} before importing more pages.`);
}

export async function addWebSource(url: string, label: string): Promise<{ ok?: boolean; error?: string; ai?: boolean }> {
  try {
    await guard();
    const list = await readSources();
    if (list.length >= MAX_SOURCES) return { error: `You can keep up to ${MAX_SOURCES} sources — remove one first.` };
    const page = await fetchPublicText(String(url ?? ""));
    if (list.some((s) => s.url === page.url)) return { error: "That page is already in your sources." };
    const { summary, ai } = await summarise(page);
    const name = String(label ?? "").trim().slice(0, 60) || page.title.slice(0, 60) || new URL(page.url).hostname;
    await saveSources([{ url: page.url, label: name, summary, fetchedAt: new Date().toISOString().slice(0, 10), ai }, ...list]);
    await audit("web_source_added", true, page.url);
    return { ok: true, ai };
  } catch (err) {
    return { error: err instanceof SourceError ? err.message : "Couldn't read that page." };
  }
}

export async function refreshWebSources(onlyUrl?: string): Promise<{ ok?: boolean; error?: string; updated?: number; failed?: string[] }> {
  try {
    await guard();
    const list = await readSources();
    const failed: string[] = [];
    let updated = 0;
    for (const s of list) {
      if (onlyUrl && s.url !== onlyUrl) continue;
      try {
        const page = await fetchPublicText(s.url);
        const { summary, ai } = await summarise(page);
        Object.assign(s, { summary, ai, fetchedAt: new Date().toISOString().slice(0, 10) });
        updated++;
      } catch (err) {
        failed.push(`${s.label}: ${err instanceof SourceError ? err.message : "failed"}`);
      }
    }
    await saveSources(list);
    return { ok: true, updated, failed };
  } catch (err) {
    return { error: err instanceof SourceError ? err.message : "Refresh failed." };
  }
}

export async function removeWebSource(url: string): Promise<{ ok?: boolean }> {
  await requireAdmin();
  await saveSources((await readSources()).filter((s) => s.url !== url));
  return { ok: true };
}
