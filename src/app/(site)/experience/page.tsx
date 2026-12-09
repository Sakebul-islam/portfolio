import CtaBanner from "@/components/CtaBanner";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { Briefcase, Building2, Code2, MapPin } from "lucide-react";
import Experience, { Tenure } from "@/components/Experience";
import Learning from "@/components/Learning";
import { StackIcon } from "@/components/StackIcon";
import { Reveal } from "@/components/Reveal";
import { getJobs } from "@/lib/content";
import { getProfile } from "@/lib/settings";
import { stack } from "@/lib/data";

export const metadata: Metadata = {
  title: "Experience",
  description:
    "Work experience of Sakebul Islam — Mid-level Frontend Developer at Unlocklive IT Limited (Dhaka), building React & Next.js interfaces and ThemeForest templates, plus full-stack Node.js and PostgreSQL apps.",
  alternates: { canonical: "/experience" },
};

export default async function ExperiencePage() {
  const [jobs, profile] = await Promise.all([getJobs(), getProfile()]);
  const current = jobs.find((j) => j.end === null) ?? jobs[0];
  const first = [...jobs].sort((a, b) => a.start.localeCompare(b.start))[0];

  const facts = [
    { icon: Briefcase, label: "Current role", value: current?.title ?? profile.role },
    { icon: Building2, label: "Company", value: current?.company ?? "—" },
    { icon: MapPin, label: "Based in", value: profile.location },
    { icon: Code2, label: "Professional experience", value: first ? <Tenure start={first.start} /> : "—" },
  ];

  return (
    <main>
      <section className="page-glow mx-auto max-w-[1400px] px-5 pt-36 sm:px-8">
        <Breadcrumbs items={[{ label: "Experience" }]} />
        <p className="label mt-8">Experience · Career so far</p>
        <h1 className="mt-6 max-w-5xl text-[clamp(2.8rem,7.5vw,7rem)] leading-[0.92] font-medium tracking-[-0.045em]">
          Where I&apos;ve been <span className="serif text-volt">building.</span>
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-dim text-pretty">
          Production React &amp; Next.js work, premium ThemeForest templates and full-stack Next.js and Node.js apps — plus what I&apos;m learning next.
        </p>

        <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {facts.map(({ icon: Icon, label, value }, i) => (
            <Reveal key={label} delay={i * 0.05}>
              <div className="flex h-full items-start gap-3 rounded-xl border border-line bg-ink-2 p-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-volt/10 text-volt">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-dim">{label}</p>
                  <p className="mt-0.5 font-medium">{value}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <Experience jobs={jobs} variant="page" />

      <section className="mx-auto max-w-[1400px] px-5 py-16 sm:px-8">
        <p className="label mb-6">Tools I work with</p>
        <ul className="flex flex-wrap gap-2">
          {stack.map((s) => (
            <li key={s} className="inline-flex items-center gap-2 rounded-md border border-line bg-ink-2 px-3 py-2 text-sm text-dim">
              <StackIcon name={s} className="size-4" /> {s}
            </li>
          ))}
        </ul>
      </section>

      <Learning />

      <CtaBanner
        title={
          <>
            Looking for a <span className="serif text-volt">full-stack developer?</span>
          </>
        }
      />
    </main>
  );
}
