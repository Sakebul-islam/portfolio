"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CircleAlert, CloudUpload, Download, HardDriveDownload, LoaderCircle, ShieldCheck, Trash2 } from "lucide-react";
import { backupToCloudNow, deleteCloudBackup } from "@/app/admin/backups-actions";
import type { BackupStatus, CloudBackup } from "@/lib/features/backups";
import { LocalTime, card, h2, kb } from "./shared";
import ScheduleCard from "./ScheduleCard";
import { fmt12 } from "./time";
import { useBackupWatch } from "./useBackupWatch";

type Props = {
  status: BackupStatus;
  cloud: { items: CloudBackup[]; error?: string };
  timezones: string[];
  keepOptions: readonly number[];
};

export default function BackupsPanel({ status, cloud, timezones, keepOptions }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const r = status.lastResult;
  const failed = r && !r.ok;
  // From the scheduled time until the new backup shows up, the page refreshes itself.
  const watching = useBackupWatch({ next: status.next, active: status.cloudReady && status.schedule.enabled, last: r });

  function backupNow() {
    start(async () => {
      const out = await backupToCloudNow();
      if (out.error) toast.error(out.error);
      else toast.success(`Saved ${out.name} (${out.kb} KB) to Cloudinary`);
      router.refresh();
    });
  }

  return (
    <>
      {/* ───────── Status ───────── */}
      <section className={`${card} relative overflow-hidden`}>
        <div aria-hidden className={`absolute -top-24 -right-24 size-64 rounded-full blur-3xl ${failed ? "bg-red-500/10" : status.last ? "bg-volt/15" : "bg-transparent"}`} />
        <div className="relative grid gap-5 sm:grid-cols-2">
          <div>
            <p className="label">Last cloud backup</p>
            {status.last ? (
              <>
                <p className="mt-2 text-2xl font-medium tracking-tight">
                  <LocalTime iso={status.last} />
                </p>
                {r?.ok && r.counts && (
                  <p className="mt-2 text-sm text-dim">
                    {kb(r.bytes)} · {r.counts.posts ?? 0} posts · {r.counts.projects ?? 0} projects · {r.counts.messages ?? 0} messages ·{" "}
                    {r.counts.subscribers ?? 0} subscribers
                    {r.counts.pageViews != null && <> · {r.counts.pageViews} page views · {r.counts.uptimeChecks ?? 0} uptime checks</>}{" "}
                    <span className="text-dim/70">({r.trigger === "auto" ? "automatic" : "manual"})</span>
                  </p>
                )}
              </>
            ) : (
              <p className="mt-2 text-2xl font-medium tracking-tight">None yet</p>
            )}
          </div>
          <div>
            <p className="label">Next automatic backup</p>
            <p className="mt-2 flex items-center gap-2.5 text-2xl font-medium tracking-tight" aria-live="polite">
              {!status.cloudReady ? (
                "Paused"
              ) : !status.schedule.enabled ? (
                "Off"
              ) : watching ? (
                <>
                  <LoaderCircle aria-hidden className="size-5 animate-spin text-volt" /> Running now
                </>
              ) : status.next ? (
                <LocalTime iso={status.next} />
              ) : (
                "Within 5 minutes"
              )}
            </p>
            <p className="mt-2 text-sm text-dim">
              {!status.cloudReady
                ? "Add your Cloudinary keys in Settings → Media."
                : !status.schedule.enabled
                  ? "Turn on the automatic backup below."
                  : watching
                    ? "The scheduler runs every 5 minutes — this page updates by itself as soon as the backup is saved."
                    : `Every day at ${fmt12(status.schedule.time)} (${status.schedule.timezone}), within 5 minutes of that time. This page updates by itself.`}
            </p>
          </div>
        </div>

        {failed && (
          <p className="relative mt-5 flex gap-2 rounded-lg border border-red-400/30 bg-red-400/5 p-3 text-sm text-red-200">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-300" />
            <span>
              The last {r.trigger === "auto" ? "automatic" : "manual"} backup failed (<LocalTime iso={r.at} />): {r.error}
            </span>
          </p>
        )}

        <div className="relative mt-6 flex flex-wrap gap-2">
          <a
            href="/admin/backup-download"
            download
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink transition hover:brightness-95"
          >
            <HardDriveDownload className="size-4" /> Download backup now
          </a>
          <button
            type="button"
            onClick={backupNow}
            disabled={busy || !status.cloudReady}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm transition hover:border-volt/50 hover:text-volt disabled:opacity-50"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <CloudUpload className="size-4" />}
            {busy ? "Backing up…" : "Back up to cloud now"}
          </button>
        </div>
        <p className="relative mt-4 flex gap-2 text-xs leading-relaxed text-dim">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-volt" />
          Every backup holds everything in the admin: posts, projects, experience, inbox, settings, auto-blog history, analytics, AI chat questions, uptime and the security log. It includes private data (messages, subscriber emails, encrypted keys), so keep downloaded copies somewhere safe.
        </p>
      </section>

      {/* ───────── Schedule ───────── */}
      <ScheduleCard
        key={JSON.stringify(status.schedule)}
        schedule={status.schedule}
        timezones={timezones}
        keepOptions={keepOptions}
        cloudReady={status.cloudReady}
      />

      {/* ───────── Cloud list ───────── */}
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={h2}>
            <CloudUpload className="size-4 text-volt" /> Cloud backups
          </h2>
          <span className="font-mono text-xs text-dim">
            {cloud.items.length} stored · newest {status.keep} kept
          </span>
        </div>
        <p className="mt-1 text-sm text-dim">Private files in Cloudinary (portfolio/backups). Download links are signed and expire after 10 minutes.</p>

        {cloud.error ? (
          <p className="mt-4 rounded-lg border border-red-400/30 bg-red-400/5 p-3 text-sm text-red-200">Couldn&apos;t list cloud backups: {cloud.error}</p>
        ) : cloud.items.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-line p-6 text-center text-sm text-dim">
            {status.cloudReady ? "No cloud backups yet." : "Cloudinary isn't set up yet."}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line">
            {cloud.items.map((b, i) => (
              <CloudRow key={b.id} item={b} newest={i === 0} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function CloudRow({ item, newest }: { item: CloudBackup; newest: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [gone, setGone] = useState(false);

  async function remove() {
    const ok = await confirmDialog({
      title: "Delete this cloud backup?",
      message: (
        <>
          <span className="font-mono text-paper">{item.name}</span> will be permanently deleted from Cloudinary.
        </>
      ),
      tone: "danger",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteCloudBackup(item.id);
      if (r.error) return void toast.error(r.error);
      setGone(true);
      toast.success("Backup deleted");
      router.refresh();
    });
  }

  if (gone) return null;
  return (
    <li className="flex flex-wrap items-center gap-3 bg-ink/40 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm">
          <LocalTime iso={item.createdAt} />
          {newest && <span className="rounded-full border border-volt/40 bg-volt/10 px-2 py-px text-[10px] text-volt">latest</span>}
        </p>
        <p className="truncate font-mono text-[11px] text-dim">
          {item.name} · {kb(item.bytes)}
        </p>
      </div>
      <a
        href={`/admin/backup-download?id=${encodeURIComponent(item.id)}`}
        target="_blank"
        rel="noopener"
        className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-dim hover:bg-ink-3 hover:text-paper"
      >
        <Download className="size-3.5" /> Download
      </a>
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        aria-label={`Delete backup ${item.name}`}
        className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-dim hover:bg-ink-3 hover:text-red-300 disabled:opacity-50"
      >
        {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />} Delete
      </button>
    </li>
  );
}
