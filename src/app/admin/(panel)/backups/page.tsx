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
      <PageHead
        title="Backups"
        intro={`${
          status.schedule.enabled ? `A copy of everything in the admin is saved to Cloudinary every day at ${fmt12(status.schedule.time)}.` : "Automatic backups are off."
        } The newest ${status.keep} are kept.`}
      />
      <div className="space-y-6 pb-24">
        <BackupsPanel status={status} cloud={cloud} timezones={BACKUP_TIMEZONES} keepOptions={KEEP_OPTIONS} />
        <RestorePanel />
      </div>
    </>
  );
}
