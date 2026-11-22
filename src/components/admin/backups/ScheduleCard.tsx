"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CalendarClock, LoaderCircle, Save } from "lucide-react";
import { saveBackupSchedule } from "@/app/admin/backups-actions";
import type { BackupSchedule } from "@/lib/features/backups";
import { inputCls } from "@/components/admin/fields";
import { card, h2 } from "./shared";
import { fmt12 } from "./time";

type Props = { schedule: BackupSchedule; timezones: string[]; keepOptions: readonly number[]; cloudReady: boolean };

/** Automatic daily backup: on/off, time of day, time zone and how many backups to keep. */
export default function ScheduleCard({ schedule, timezones, keepOptions, cloudReady }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [form, setForm] = useState(schedule);
  const dirty = (Object.keys(schedule) as (keyof BackupSchedule)[]).some((k) => form[k] !== schedule[k]);
  const set = <K extends keyof BackupSchedule>(k: K, v: BackupSchedule[K]) => setForm((f) => ({ ...f, [k]: v }));

  function save() {
    start(async () => {
      const r = await saveBackupSchedule(form);
      if (r.error || !r.schedule) return void toast.error(r.error ?? "Couldn't save the schedule.");
      setForm(r.schedule);
      toast.success(r.schedule.enabled ? `Daily backup set for ${fmt12(r.schedule.time)} (${r.schedule.timezone})` : "Automatic backups turned off");
      router.refresh();
    });
  }

  return (
    <section className={card} aria-labelledby="backup-schedule-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="backup-schedule-title" className={h2}>
            <CalendarClock className="size-4 text-volt" /> Automatic backup
          </h2>
          <p className="mt-1 text-sm text-dim">
            {form.enabled
              ? `A cloud backup is made every day at ${fmt12(form.time)} (${form.timezone}) — within 2 minutes of that time, since the scheduler runs every 2 minutes. If the site was asleep, it's made on the next run.`
              : "Automatic backups are off — only manual backups are made."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={form.enabled}
          aria-label="Automatic daily backup"
          onClick={() => set("enabled", !form.enabled)}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition ${form.enabled ? "border-volt bg-volt" : "border-line bg-ink-3"}`}
        >
          <span className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition ${form.enabled ? "translate-x-5 bg-ink" : "bg-paper"}`} />
        </button>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <label className="block space-y-1.5">
          <span className="text-xs font-medium tracking-wide text-paper/80">Time of day</span>
          <input
            type="time"
            value={form.time}
            onChange={(e) => e.target.value && set("time", e.target.value.slice(0, 5))}
            disabled={!form.enabled}
            className={`${inputCls} [color-scheme:dark] disabled:opacity-50`}
          />
          <span className="block text-xs text-dim">{fmt12(form.time)}</span>
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium tracking-wide text-paper/80">Time zone</span>
          <select value={form.timezone} onChange={(e) => set("timezone", e.target.value)} disabled={!form.enabled} className={`${inputCls} disabled:opacity-50`}>
            {timezones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium tracking-wide text-paper/80">Keep in the cloud</span>
          <select value={form.keep} onChange={(e) => set("keep", Number(e.target.value))} className={inputCls}>
            {keepOptions.map((n) => (
              <option key={n} value={n}>
                Newest {n} backups
              </option>
            ))}
          </select>
          <span className="block text-xs text-dim">Older ones are deleted after each backup.</span>
        </label>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || !dirty}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-5 text-sm font-medium text-ink transition hover:brightness-95 disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          {busy ? "Saving…" : "Save schedule"}
        </button>
        {dirty && !busy && (
          <button type="button" onClick={() => setForm(schedule)} className="text-sm text-dim hover:text-paper">
            Reset
          </button>
        )}
        {!cloudReady && <span className="text-xs text-amber-200">Backups are paused until Cloudinary is set up (Settings → Media).</span>}
      </div>
    </section>
  );
}
