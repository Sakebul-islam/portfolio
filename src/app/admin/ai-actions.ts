"use server";
import { requireAdmin } from "@/lib/auth";
import { clientInfo, rateLimit, waitText } from "@/lib/security";
import { AiError, aiErrorMessage, generateGemini } from "@/lib/gemini";
import { getSetting } from "@/lib/settings";
import { slugify } from "@/lib/slug";

export type DraftRequest = {
  notes: string;
  tone: "friendly" | "professional" | "technical" | "storytelling";
  length: "short" | "medium" | "long";
  language: "English" | "Bangla";
};

export type Draft = { title: string; slug: string; excerpt: string; tags: string[]; content: string };

const WORDS = { short: "450–650", medium: "850–1200", long: "1500–2000" } as const;

function parseJson(text: string): Partial<Draft> {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    // AiError, so the admin sees this message instead of the generic "AI is busy".
    const bad = new AiError("The AI's reply came back cut off or malformed — please try again (a shorter length helps).");
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) throw bad;
    try {
      return JSON.parse(m[0]);
    } catch {
      throw bad;
    }
  }
}

/** Turns rough notes into a complete, publish-ready Markdown blog post (as a draft for review). */
export async function generatePostDraft(req: DraftRequest): Promise<{ draft?: Draft; error?: string }> {
  await requireAdmin();
  const notes = String(req?.notes ?? "").trim();
  if (notes.length < 20) return { error: "Add a bit more to work with — at least a sentence or two." };
  if (notes.length > 12_000) return { error: "That's a lot of notes — please keep it under 12,000 characters." };

  const { ip } = await clientInfo();
  const limit = await rateLimit(`ai-writer:${ip}`, 20, 3600);
  if (!limit.ok) return { error: `AI writer limit reached — try again in ${waitText(limit.retryAfterSec)}.` };

  const key = await getSetting("ai.geminiKey");
  if (!key) return { error: "Add a Gemini API key in Settings → AI assistant first." };

  const tone = ["friendly", "professional", "technical", "storytelling"].includes(req.tone) ? req.tone : "friendly";
  const length = (["short", "medium", "long"].includes(req.length) ? req.length : "medium") as DraftRequest["length"];
  const language = req.language === "Bangla" ? "Bangla (Bengali script)" : "English";

  const system = `You are a senior technical writer ghost-writing for Sakebul Islam, a full-stack developer (React, Next.js, Node.js) from Bangladesh (Mid-level Frontend Developer at Unlocklive IT Limited, learning AI-driven engineering).
Write in first person as Sakebul, in a ${tone} tone, in ${language}.
Turn the author's notes into ONE complete, well-structured blog post of about ${WORDS[length]} words.

Rules:
- Keep every fact, opinion and claim from the notes. Do NOT invent statistics, quotes, clients, employers, dates or personal experiences that aren't in the notes. General, well-known technical facts are fine.
- Strong hook in the first paragraph (no "In today's world…" clichés), clear ## and ### sections, short paragraphs, bullet lists where useful, \`inline code\` and fenced code blocks with a language tag when relevant, and a short conclusion with a takeaway.
- Do not repeat the title as a heading inside the content.
- Return ONLY valid JSON (no markdown fences) with exactly these keys:
  {"title": string (max 80 chars, specific and compelling), "excerpt": string (1–2 sentences, max 200 chars), "tags": string[] (2–4 short tags), "content": string (the Markdown body)}`;

  try {
    // JSON drafts are long, so allow time to write — but skip a model that hasn't started in 10 s.
    const { text } = await generateGemini({
      apiKey: key,
      contents: [{ role: "user", parts: [{ text: `Author's notes:\n"""\n${notes}\n"""` }] }],
      config: { systemInstruction: system, temperature: 0.7, maxOutputTokens: 8192, responseMimeType: "application/json" },
      firstTokenMs: 10_000,
      totalMs: 120_000,
    });
    const out = parseJson(text);
    const title = String(out.title ?? "").trim().slice(0, 120);
    const content = String(out.content ?? "").trim();
    if (!title || content.length < 200) throw new AiError("The draft came back incomplete — please try again.");
    return {
      draft: {
        title,
        slug: slugify(title),
        excerpt: String(out.excerpt ?? "").trim().slice(0, 300),
        tags: (Array.isArray(out.tags) ? out.tags : []).map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 5),
        content,
      },
    };
  } catch (err) {
    return { error: aiErrorMessage(err) };
  }
}

/**
 * "Expand with AI" for Admin → AI knowledge.
 * Turns a short note into clear, organised knowledge lines and merges them with the existing notes.
 * Never invents facts: missing details become TODO questions (which the chat ignores).
 */
export async function expandKnowledge(input: { note: string; existing: string }): Promise<{ text?: string; added?: number; error?: string }> {
  await requireAdmin();
  const note = String(input?.note ?? "").trim();
  const existing = String(input?.existing ?? "").trim().slice(0, 25_000);
  if (note.length < 3) return { error: "Write a short note first." };
  if (note.length > 4000) return { error: "Keep the quick note under 4,000 characters." };

  const { ip } = await clientInfo();
  const limit = await rateLimit(`ai-knowledge:${ip}`, 30, 3600);
  if (!limit.ok) return { error: `Limit reached — try again in ${waitText(limit.retryAfterSec)}.` };

  const key = await getSetting("ai.geminiKey");
  if (!key) return { error: "Add a Gemini API key in Settings → AI assistant first." };

  const system = `You maintain the private knowledge file that a portfolio chatbot uses to answer questions about Sakebul Islam.
Merge the NEW NOTE into the EXISTING KNOWLEDGE and return the full, updated file as plain text.

Format:
- One fact per line as "Topic: sentence(s) in first person" (e.g. "Education: I studied …"). Group related lines; keep a sensible order (identity, work, education, skills, projects, achievements, goals, personal).
- Expand terse notes into clear, natural, complete sentences (fix spelling, expand abbreviations like CSE → Computer Science and Engineering).
- Keep every existing fact unless the new note clearly corrects it. Remove exact duplicates.
- Keep existing TODO lines unless the new note answers them.

Strict honesty rules:
- NEVER invent facts, numbers, dates, names, grades, employers or opinions that are not in the note or existing knowledge.
- Where a useful detail is missing, add a line starting with "TODO:" asking for it (max 4 new TODO lines).
- Plain text only. No markdown, no bullets, no headings, no commentary before or after.`;

  try {
    const { text: raw } = await generateGemini({
      apiKey: key,
      contents: [{ role: "user", parts: [{ text: `EXISTING KNOWLEDGE:\n"""\n${existing || "(empty)"}\n"""\n\nNEW NOTE:\n"""\n${note}\n"""` }] }],
      config: { systemInstruction: system, temperature: 0.3, maxOutputTokens: 8192 },
      firstTokenMs: 10_000,
      totalMs: 90_000,
    });
    const text = raw.replace(/^```\w*\s*|```\s*$/g, "").trim();
    if (text.length < 10) throw new AiError("Empty response — please try again.");
    const before = new Set(existing.split("\n").map((l) => l.trim()).filter(Boolean));
    const added = text.split("\n").filter((l) => l.trim() && !before.has(l.trim())).length;
    return { text, added };
  } catch (err) {
    return { error: aiErrorMessage(err) };
  }
}
