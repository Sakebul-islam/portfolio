"use client";
import { useEffect, useState } from "react";
import { Briefcase, Building2, CalendarDays, MapPin } from "lucide-react";
import { independent, type Job } from "@/lib/data";
import { Reveal, SectionHead } from "./Reveal";
import { StackIcon } from "./StackIcon";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmt(iso: string) {
  const [y, m] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** LinkedIn-style tenure, counting the start month: Apr 2024 → Nov 2026 = "2 yrs 8 mos". */
function tenure(start: string, end: string | null, now: Date) {
  const [sy, sm] = start.split("-").map(Number);
  const [ey, em] = end ? end.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1];
  const total = (ey - sy) * 12 + (em - sm) + 1;
  const y = Math.floor(total / 12);
  const m = total % 12;
  return [y && `${y} yr${y > 1 ? "s" : ""}`, m && `${m} mo${m > 1 ? "s" : ""}`].filter(Boolean).join(" ");
}

function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setNow(new Date()), 0);
    return () => clearTimeout(t);
  }, []);
  return now;
}

/** `heading`: h2 on the standalone /experience page (no section heading above), h3 inside the homepage section. */
function JobCard({ job, heading: Heading = "h3" }: { job: Job; heading?: "h2" | "h3" }) {
  const now = useNow();
  const current = job.end === null;
  return (
    <article className="tile relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 -right-40 size-[28rem] rounded-full bg-volt/10 blur-3xl"
      />
      <div className="relative grid lg:grid-cols-12">
        {/* Left: role meta */}
        <div className="border-b border-line p-7 sm:p-10 lg:col-span-5 lg:border-r lg:border-b-0">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-paper font-mono text-lg font-bold text-ink">
              {job.monogram}
            </span>
            <div>
              <p className="text-lg font-medium">{job.company}</p>
              <p className="text-sm text-dim">
                {job.type} · {job.mode}
              </p>
            </div>
          </div>

          <Heading className="mt-10 text-4xl leading-[1] font-medium tracking-tight sm:text-5xl">{job.title}</Heading>

          {current && (
            <span className="mt-5 inline-flex items-center gap-2 rounded-full border border-volt/30 bg-volt/10 px-3 py-1 text-xs text-volt">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-volt opacity-70" />
                <span className="relative inline-flex size-2 rounded-full bg-volt" />
              </span>
              Currently working here
            </span>
          )}

          <dl className="mt-10 space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <dt className="shrink-0">
                <CalendarDays aria-hidden className="mt-0.5 size-4 text-dim" />
                <span className="sr-only">Dates</span>
              </dt>
              <dd>
                  {fmt(job.start)} — {job.end ? fmt(job.end) : "Present"}
                </dd>
            </div>
            <div className="flex items-start gap-3">
              <dt className="shrink-0">
                <Briefcase aria-hidden className="mt-0.5 size-4 text-dim" />
                <span className="sr-only">Duration</span>
              </dt>
              <dd className="tabular-nums">{now ? tenure(job.start, job.end, now) : "—"}</dd>
            </div>
            <div className="flex items-start gap-3">
              <dt className="shrink-0">
                <MapPin aria-hidden className="mt-0.5 size-4 text-dim" />
                <span className="sr-only">Location</span>
              </dt>
              <dd>{job.location}</dd>
            </div>
            <div className="flex items-start gap-3">
              <dt className="shrink-0">
                <Building2 aria-hidden className="mt-0.5 size-4 text-dim" />
                <span className="sr-only">Employment</span>
              </dt>
              <dd>
                  {job.type} · {job.mode}
                </dd>
            </div>
          </dl>
        </div>

        {/* Right: what I do */}
        <div className="p-7 sm:p-10 lg:col-span-7">
          <p className="label">The role</p>
          <p className="mt-4 text-xl leading-snug tracking-tight text-pretty sm:text-2xl">{job.summary}</p>

          <p className="label mt-10">What I do</p>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {job.highlights.map((h, i) => (
              <li key={h} className="flex gap-5 py-4">
                <span className="font-mono text-sm text-volt">0{i + 1}</span>
                <span className="leading-relaxed">{h}</span>
              </li>
            ))}
          </ul>

          <p className="label mt-10">Tools I use here</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {job.stack.map((s) => (
              <li
                key={s}
                className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm text-dim"
              >
                <StackIcon name={s} className="size-4" />
                {s}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

export default function Experience({ jobs, variant = "section" }: { jobs: Job[]; variant?: "section" | "page" }) {
  const now = useNow();
  // Earliest start date across all roles, for the running total.
  const first = [...jobs].sort((a, b) => a.start.localeCompare(b.start))[0];
  return (
    <section id="experience" className={`mx-auto max-w-[1400px] px-5 sm:px-8 ${variant === "page" ? "py-12" : "py-28"}`}>
      {variant === "section" && (
      <SectionHead
        index="03"
        label="Experience"
        title={[
          <span key="1">Where I&apos;ve</span>,
          <span key="2">
            been <span className="serif">working.</span>
          </span>,
        ]}
        aside={
          <span className="label">
            Total · <span className="text-paper">{now && first ? tenure(first.start, null, now) : "—"}</span>
          </span>
        }
      />
      )}

      <div className="space-y-6">
        {jobs.map((job) => (
          <Reveal key={job.company + job.start}>
            <JobCard job={job} heading={variant === "page" ? "h2" : "h3"} />
          </Reveal>
        ))}

        <Reveal delay={0.05}>
          <div className="tile flex flex-col gap-4 p-7 sm:flex-row sm:items-center sm:justify-between sm:p-10">
            <div className="max-w-2xl">
              <p className="label">{independent.when}</p>
              {variant === "page" ? (
                <h2 className="mt-2 text-2xl font-medium tracking-tight">{independent.title}</h2>
              ) : (
                <h3 className="mt-2 text-2xl font-medium tracking-tight">{independent.title}</h3>
              )}
              <p className="mt-2 leading-relaxed text-dim text-pretty">{independent.summary}</p>
            </div>
            <a
              href="#work"
              className="shrink-0 self-start rounded-full border border-line px-5 py-2.5 text-sm transition hover:border-paper/40 sm:self-center"
            >
              See the projects ↑
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** Live "2 yrs 8 mos" since a YYYY-MM start (computed in the browser, so pages can stay static). */
export function Tenure({ start }: { start: string }) {
  const now = useNow();
  return <>{now ? tenure(start, null, now) : "—"}</>;
}
