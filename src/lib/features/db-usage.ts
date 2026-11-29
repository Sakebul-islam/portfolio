import "server-only";
import { db, schema } from "@/db";
import { monthKey } from "@/db/usage";
import { getSettingStrict } from "@/lib/settings";

/** Neon free plan: 5 GB of network transfer a month (data sent from the database to the site). */
export const DB_TRANSFER_LIMIT = 5 * 1024 ** 3;
/** Email once a month when usage passes this share of the allowance. */
export const DB_ALERT_AT = 0.8;

export type DbUsage = { month: string; bytes: number; limit: number; share: number };

/** This month's measured database transfer (see src/db/usage.ts). */
export async function getDbUsage(now = new Date()): Promise<DbUsage | null> {
  const r = await getSettingStrict(monthKey(now));
  if (!r.ok) return null;
  const bytes = Number(r.value) || 0;
  return { month: now.toISOString().slice(0, 7), bytes, limit: DB_TRANSFER_LIMIT, share: bytes / DB_TRANSFER_LIMIT };
}

export const formatBytes = (b: number) =>
  b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`;

/**
 * Daily check (maintenance job): once this month's transfer passes 80% of the allowance, email the owner —
 * once per month — so the database is never cut off by surprise again.
 */
export async function dbUsageAlert(now = new Date()): Promise<string> {
  const u = await getDbUsage(now);
  if (!u) return "db usage: unreadable";
  const summary = `db usage: ${formatBytes(u.bytes)} of ${formatBytes(u.limit)} (${(u.share * 100).toFixed(1)}%)`;
  if (u.share < DB_ALERT_AT || !db) return summary;
  const mark = `${monthKey(now)}.alerted`;
  const already = await getSettingStrict(mark);
  if (!already.ok || already.value) return summary;
  const { notifyOwner } = await import("@/lib/mailer");
  const sent = await notifyOwner(
    `Database transfer at ${Math.round(u.share * 100)}% of this month's limit`,
    `<p style="font-size:15px;line-height:1.6">sakebul.com has used <strong>${formatBytes(u.bytes)}</strong> of the database's <strong>${formatBytes(u.limit)}</strong> monthly network transfer (Neon free plan). At 100% Neon refuses every query until the month resets, and the blog and admin stop working.</p>
<p style="font-size:15px;line-height:1.6">Open <strong>Admin → Dashboard</strong> to watch it. If it keeps climbing, check Neon's Usage page or upgrade the Neon plan before it runs out.</p>`,
  );
  if (sent) {
    await db
      .insert(schema.settings)
      .values({ key: mark, value: now.toISOString(), encrypted: false, updatedAt: now })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: now.toISOString(), updatedAt: now } });
  }
  return `${summary} · ${sent ? "alert emailed" : "alert not sent (mail not set up)"}`;
}
