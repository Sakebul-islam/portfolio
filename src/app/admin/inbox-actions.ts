"use server";
import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { isUuid } from "@/lib/ids";

const need = () => {
  if (!db) throw new Error("Database not connected.");
  return db;
};
const refresh = () => revalidatePath("/admin", "layout"); // updates the list + sidebar unread badge

export async function setMessageRead(id: string, read: boolean) {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid message." };
  await need().update(schema.messages).set({ read }).where(eq(schema.messages.id, id));
  refresh();
  return { ok: true };
}

export async function markAllRead() {
  await requireAdmin();
  await need().update(schema.messages).set({ read: true }).where(eq(schema.messages.read, false));
  refresh();
}

export async function deleteMessage(id: string) {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid message." };
  await need().delete(schema.messages).where(eq(schema.messages.id, id));
  refresh();
  return { ok: true };
}

export async function deleteMessages(ids: string[]) {
  await requireAdmin();
  const clean = (Array.isArray(ids) ? ids : []).filter(isUuid).slice(0, 200);
  if (clean.length) await need().delete(schema.messages).where(inArray(schema.messages.id, clean));
  refresh();
  return { ok: true, count: clean.length };
}
