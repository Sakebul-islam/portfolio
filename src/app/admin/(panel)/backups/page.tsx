import { connection } from "next/server";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import BackupsPanel from "@/components/admin/backups/BackupsPanel";
import RestorePanel from "@/components/admin/backups/RestorePanel";
import { fmt12 } from "@/components/admin/backups/time";
import { BACKUP_TIMEZONES, KEEP_OPTIONS, backupStatus, listCloudBackups, type CloudBackup } from "@/lib/features/backups";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function BackupsPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="Backups" /><NoDb /></>);

  const status = await backupStatus();
  let cloud: { items: CloudBackup[]; error?: string } = { items: [] };
  if (status.cloudReady) {
    try {
      cloud = { items: await listCloudBackups() };
    } catch (err) {
      cloud = { items: [], error: (err as Error).message };
    }
  }

  return (
    <>
      <PageHead title="Backups" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        A backup is one JSON file with everything in the admin: posts, projects, experience, testimonials, subscribers, inbox, sent emails,
        settings (secret settings stay encrypted), auto-blog history, analytics, AI chat questions, uptime and the security log.{" "}
        {status.schedule.enabled
          ? `Every day at ${fmt12(status.schedule.time)} (${status.schedule.timezone}) a copy is saved privately to Cloudinary`
          : "Automatic backups are off; copies you make are saved privately to Cloudinary"}
        ; the newest {status.keep} are kept.
      </p>
      <div className="space-y-6 pb-24">
        <BackupsPanel status={status} cloud={cloud} timezones={BACKUP_TIMEZONES} keepOptions={KEEP_OPTIONS} />
        <RestorePanel />
      </div>
    </>
  );
}
