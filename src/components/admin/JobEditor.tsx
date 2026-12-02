"use client";
import { useActionState, useState } from "react";
import { saveJob } from "@/app/admin/actions";
import { Field, SaveButton, inputCls, useResultToast } from "./fields";

export type JobInput = {
  id?: string;
  title: string;
  company: string;
  monogram: string;
  logo: string;
  type: string;
  mode: string;
  location: string;
  start: string;
  end: string | null;
  summary: string;
  highlights: string[];
  stack: string[];
  products: string[];
  sortOrder: number;
};

const TYPES = ["Full-time", "Part-time", "Contract", "Freelance", "Internship"];
const MODES = ["On-site", "Hybrid", "Remote"];

export default function JobEditor({ job, created }: { job: JobInput; created?: boolean }) {
  const [state, action] = useActionState(saveJob, undefined);
  useResultToast(state, created);
  const [current, setCurrent] = useState(job.end === null);

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[1fr_320px]">
      {job.id && <input type="hidden" name="id" value={job.id} />}
      <div className="space-y-5 rounded-xl border border-line bg-ink-2 p-5 sm:p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Job title *">
            <input name="title" defaultValue={job.title} required className={inputCls} />
          </Field>
          <Field label="Company *">
            <input name="company" defaultValue={job.company} required className={inputCls} />
          </Field>
          <Field label="Location">
            <input name="location" defaultValue={job.location} placeholder="Mirpur, Dhaka, Bangladesh" className={inputCls} />
          </Field>
          <Field label="Badge letters" hint="2–4 letters shown in the logo square.">
            <input name="monogram" defaultValue={job.monogram} maxLength={4} className={`${inputCls} font-mono uppercase`} />
          </Field>
          <Field label="Logo" hint="Optional. A /path or https:// image link (SVG or PNG). Replaces the badge letters.">
            <input name="logo" defaultValue={job.logo} placeholder="/logos/company.svg" className={inputCls} />
          </Field>
        </div>
        <Field label="Summary" hint="One sentence about the role.">
          <textarea name="summary" defaultValue={job.summary} rows={2} className={inputCls} />
        </Field>
        <Field label="Products" hint="One product per line: Name | https://link | one-line description | what I did | what I did … (use **bold** for key words). E.g. Muckard | https://muckard.com | Automated crypto trading platform | Built the **Next.js dashboard**">
          <textarea name="products" defaultValue={job.products.join("\n")} rows={6} className={inputCls} />
        </Field>
        <Field label="What I do" hint="One highlight per line. Wrap key words or numbers in **double asterisks** to make them bold.">
          <textarea name="highlights" defaultValue={job.highlights.join("\n")} rows={8} className={inputCls} />
        </Field>
        <Field label="Tools used" hint="Comma-separated, e.g. React, Next.js, Tailwind">
          <input name="stack" defaultValue={job.stack.join(", ")} className={inputCls} />
        </Field>
      </div>

      <aside className="space-y-5 xl:sticky xl:top-6 xl:self-start">
        <div className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Type">
              <select name="type" defaultValue={job.type} className={inputCls}>
                {TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Work mode">
              <select name="mode" defaultValue={job.mode} className={inputCls}>
                {MODES.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
            <Field label="Start *">
              <input name="start" type="month" defaultValue={job.start} required className={inputCls} />
            </Field>
            <Field label="End">
              <input name="end" type="month" defaultValue={job.end ?? ""} disabled={current} className={`${inputCls} disabled:opacity-40`} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="current" checked={current} onChange={(e) => setCurrent(e.target.checked)} className="size-4 accent-[var(--volt)]" />
            I currently work here
          </label>
          <Field label="Order" hint="Lower shows first.">
            <input name="sortOrder" type="number" defaultValue={job.sortOrder} className={inputCls} />
          </Field>
          <SaveButton label={job.id ? "Save changes" : "Add experience"} />
        </div>
      </aside>
    </form>
  );
}
