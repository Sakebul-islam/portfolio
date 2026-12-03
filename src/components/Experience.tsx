"use client";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Boxes, Briefcase, Building2, CalendarDays, MapPin } from "lucide-react";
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

/** "Led **4 engineers**" → text with the starred parts bold (no HTML is ever parsed). */
function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <strong key={i} className="font-semibold text-paper">
            {p}
          </strong>
        ) : (
          p
        ),
      )}
    </>
  );
}

/**
 * "Name | https://link | one-line description | what I did | what I did …" →
 * { name, url, about, points } (url only for http(s) links; everything after the name is optional).
 */
function product(entry: string) {
  const [name = "", link = "", about = "", ...points] = entry.split("|").map((s) => s.trim());
  return { name, url: /^https?:\/\//i.test(link) ? link : "", about, points: points.filter(Boolean) };
}

/** `heading`: h2 on the standalone /experience page (no section heading above), h3 inside the homepage section. */
function JobCard({ job, heading: Heading = "h3" }: { job: Job; heading?: "h2" | "h3" }) {
  const now = useNow();
  const current = job.end === null;
  const Sub = Heading === "h2" ? "h3" : "h4";
  return (
    // overflow-clip (not hidden): hidden makes the card a scroll container, which stops the left column sticking.
    <article className="tile relative overflow-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 -right-40 size-[28rem] rounded-full bg-volt/10 blur-3xl"
      />
      <div className="relative grid lg:grid-cols-12">
        {/* Left: role meta — stays in view on desktop while the longer right column scrolls past. */}
        <div className="border-b border-line p-7 sm:p-10 lg:sticky lg:top-20 lg:col-span-5 lg:self-start lg:border-b-0">
          <div className="flex items-center gap-4">
            {job.logo ? (
              // White tile in both themes so a full-colour logo always reads.
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-line bg-white p-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, any host */}
                <img src={job.logo} alt={`${job.company} logo`} width={36} height={36} className="size-full object-contain" />
              </span>
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-paper font-mono text-lg font-bold text-ink">
                {job.monogram}
              </span>
            )}
            <div>
              <p className="text-lg font-medium">{job.company}</p>
              <p className="text-sm text-dim">
                {job.type} · {job.mode}
              </p>
            </div>
          </div>

          <Heading className="mt-10 text-4xl leading-[1] font-medium tracking-tight sm:text-5xl">{job.title}</Heading>

          {current && (
            <span className="now-badge mt-6 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
              <span className="relative flex size-2">
                <span className="now-dot absolute inline-flex size-full rounded-full opacity-70 motion-safe:animate-ping" />
                <span className="now-dot relative inline-flex size-2 rounded-full" />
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
        <div className="p-7 sm:p-10 lg:col-span-7 lg:border-l lg:border-line">
          <p className="label">The role</p>
          <p className="mt-4 text-xl leading-snug tracking-tight text-pretty sm:text-2xl">{job.summary}</p>

          <p className="label mt-10">What I do</p>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {job.highlights.map((h, i) => (
              <li key={h} className="flex gap-5 py-4">
                <span className="font-mono text-sm text-volt">0{i + 1}</span>
                <span className="leading-relaxed text-paper/80">
                  <Rich text={h} />
                </span>
              </li>
            ))}
          </ul>

          {!!job.products?.length && (
            <>
              <p className="label mt-10 inline-flex items-center gap-2">
                <Boxes aria-hidden className="size-3.5" /> Products I work on
              </p>
              <ul className="mt-4 space-y-3">
                {job.products.map((entry) => {
                  const { name, url, about, points } = product(entry);
                  const host = url ? new URL(url).hostname.replace(/^www\./, "") : "";
                  return (
                    <li key={entry} className="rounded-2xl border border-line bg-ink/40 p-5 sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                        <div className="min-w-0">
                          <Sub className="text-lg font-medium tracking-tight">{name}</Sub>
                          {about && <p className="mt-0.5 text-sm text-dim">{about}</p>}
                        </div>
                        {url && (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Visit ${name} (opens in a new tab)`}
                            className="group inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 font-mono text-xs text-dim transition hover:border-paper/25 hover:text-paper"
                          >
                            {host}
                            <ArrowUpRight aria-hidden className="size-3.5 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                          </a>
                        )}
                      </div>
                      {!!points.length && (
                        <ul className="mt-4 space-y-2.5 text-[0.95rem] leading-relaxed text-paper/80">
                          {points.map((p) => (
                            <li key={p} className="flex gap-3">
                              <span aria-hidden className="mt-[0.6rem] size-1.5 shrink-0 rounded-full bg-paper/40" />
                              <span>
                                <Rich text={p} />
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <p className="label mt-10">Tools I use here</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {job.stack.map((s) => (
              <li
                key={s}
                className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm text-paper/80"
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
    <section id="experience" className={`mx-auto max-w-[1400px] px-5 sm:px-8 ${variant === "page" ? "py-12" : "py-8 md:py-10"}`}>
      {variant === "section" && (
      <SectionHead
        index="02"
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
            {/* Home: Work is the next section, so jump down to it. /experience: no Work section, so open /work. */}
            <a
              href={variant === "page" ? "/work" : "#work"}
              className={`btn btn-ghost ${variant === "page" ? "" : "btn-down"} h-11 shrink-0 self-start rounded-full px-5 text-sm sm:self-center`}
            >
              See the projects {variant === "page" ? <ArrowRight className="size-4" /> : <ArrowDown className="size-4" />}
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
