"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/security";
import { clearSettingsMemo, getSetting } from "@/lib/settings";
import { aboutMe } from "@/data/about-me";
import { todoLine } from "@/lib/features/ai-insights";

type Result = { ok?: boolean; error?: string; already?: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Adds `TODO: Answer visitors' question — "…"` to Admin → AI knowledge, so you remember to write the answer.
 * TODO lines are hidden from the AI until you replace them with the real answer.
 */
export async function addQuestionToKnowledge(id: string): Promise<Result> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  if (!UUID.test(String(id))) return { error: "Unknown question." };
  const [row] = await db.select({ question: schema.chatLogs.question }).from(schema.chatLogs).where(eq(schema.chatLogs.id, id)).limit(1);
  if (!row) return { error: "That question was already removed." };

  clearSettingsMemo(); // read the latest saved notes, not a 30-second-old copy
  const saved = (await getSetting("ai.knowledge")).replace(/\r\n/g, "\n").trim();
  // Same starting text the AI knowledge editor shows when nothing has been saved yet.
  const current = saved || aboutMe.trim();
  const line = todoLine(row.question);
  if (current.split("\n").some((l) => l.trim() === line)) return { ok: true, already: true };
  const next = `${current}\n${line}`;
  if (next.length > 30_000) return { error: "Your AI knowledge notes are full (30,000 characters) — tidy them up first." };

  await db
    .insert(schema.settings)
    .values({ key: "ai.knowledge", value: next, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: next, encrypted: false, updatedAt: new Date() } });
  clearSettingsMemo();
  revalidatePath("/admin/knowledge");
  revalidatePath("/admin/ai-insights");
  await audit("knowledge_todo_added", true, row.question.slice(0, 200));
  return { ok: true };
}

/** Removes one logged question (e.g. spam or a test) from the insights. */
export async function dismissChatLog(id: string): Promise<Result> {
  await requireAdmin();
  if (!db) return { error: "Database not connected." };
  if (!UUID.test(String(id))) return { error: "Unknown question." };
  await db.delete(schema.chatLogs).where(eq(schema.chatLogs.id, id));
  revalidatePath("/admin/ai-insights");
  return { ok: true };
}
