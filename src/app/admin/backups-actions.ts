"use server";
import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { TAGS } from "@/lib/content";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  RESTORABLE_TABLES,
  cloudBackup,
  deleteCloudBackups,
  isBackupId,
  restoreRows,
  saveSchedule,
  type BackupSchedule,
  type RestorableTable,
} from "@/lib/features/backups";
import { audit, clientInfo, rateLimit, waitText } from "@/lib/security";
import { SETTINGS_TAG } from "@/lib/settings";

const refresh = () => revalidatePath("/admin/backups");

/** "Back up to cloud now". */
export async function backupToCloudNow(): Promise<{ ok?: boolean; error?: string; name?: string; kb?: number }> {
  await requireAdmin();
  const { ip } = await clientInfo();
  const limit = await rateLimit(`backup-cloud:${ip}`, 10, 3600);
  if (!limit.ok) return { error: `Please wait ${waitText(limit.retryAfterSec)} before making another cloud backup.` };
  try {
    const r = await cloudBackup("manual");
    refresh();
    return { ok: true, name: r.publicId?.split("/").pop(), kb: Math.max(1, Math.round((r.bytes ?? 0) / 1024)) };
  } catch (err) {
    refresh();
    return { error: (err as Error).message };
  }
}

/** Automatic backup schedule: on/off, daily time, time zone, how many to keep. */
export async function saveBackupSchedule(input: BackupSchedule): Promise<{ ok?: boolean; error?: string; schedule?: BackupSchedule }> {
  await requireAdmin();
  try {
    const schedule = await saveSchedule(input);
    await audit(
      "backup_schedule",
      true,
      schedule.enabled ? `daily at ${schedule.time} (${schedule.timezone}), keep ${schedule.keep}` : `automatic backups off, keep ${schedule.keep}`,
    );
    refresh();
    return { ok: true, schedule };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function deleteCloudBackup(id: string): Promise<{ ok?: boolean; error?: string }> {
  await requireAdmin();
  if (!isBackupId(id)) return { error: "Unknown backup." };
  try {
    const n = await deleteCloudBackups([id]);
    await audit("backup_deleted", n > 0, id);
    refresh();
    return n > 0 ? { ok: true } : { error: "Cloudinary didn't delete it (maybe it was already gone)." };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export type RestoreBatchResult = { ok?: boolean; error?: string; inserted?: number; skipped?: number; invalid?: number };

/**
 * Restores one batch of rows for one table — inserts only the rows that are missing.
 * The browser parses the file and sends it in batches (Server Action bodies are limited to ~1 MB).
 */
export async function restoreBatch(
  meta: { format: unknown; version: unknown },
  table: RestorableTable,
  rows: unknown[],
): Promise<RestoreBatchResult> {
  await requireAdmin();
  if (meta?.format !== BACKUP_FORMAT || meta?.version !== BACKUP_VERSION) return { error: "This isn't a backup file from this site (wrong format or version)." };
  if (!RESTORABLE_TABLES.includes(table)) return { error: "This table can't be restored." };
  if (!Array.isArray(rows) || rows.length > 1000) return { error: "Bad batch." };

  const { ip } = await clientInfo();
  const limit = await rateLimit(`backup-restore:${ip}`, 400, 3600);
  if (!limit.ok) return { error: `Too many restore requests — wait ${waitText(limit.retryAfterSec)}.` };

  try {
    const r = await restoreRows(table, rows);
    await audit("backup_restore", true, `${table}: +${r.inserted} added, ${r.skipped} already there${r.invalid ? `, ${r.invalid} invalid` : ""}`);
    if (r.inserted) {
      if (table === "posts") {
        updateTag(TAGS.posts);
        const added = new Set(r.insertedKeys);
        for (const row of rows as { id?: unknown; slug?: unknown }[]) {
          if (typeof row?.slug === "string" && added.has(String(row.id))) updateTag(`post:${row.slug}`);
        }
      }
      if (table === "projects") updateTag(TAGS.projects);
      if (table === "jobs") updateTag(TAGS.jobs);
      if (table === "settings") updateTag(SETTINGS_TAG);
      revalidatePath("/", "layout"); // anything else that shows this data (testimonials, admin lists, counts)
    }
    return { ok: true, inserted: r.inserted, skipped: r.skipped, invalid: r.invalid };
  } catch (err) {
    await audit("backup_restore", false, `${table}: ${(err as Error).message}`);
    return { error: (err as Error).message.slice(0, 300) };
  }
}
