import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowUpRight,
  Boxes,
  Code2,
  GraduationCap,
  Layers,
  LayoutTemplate,
  MapPin,
  Ruler,
  Sparkles,
  Gauge,
  Users,
  Workflow,
} from "lucide-react";
import me from "../../../../public/me.png";
import Breadcrumbs from "@/components/Breadcrumbs";
import CtaBanner from "@/components/CtaBanner";
import { Tenure } from "@/components/Experience";
import { Reveal, SectionHead } from "@/components/Reveal";
import { StackIcon, stackIcons } from "@/components/StackIcon";
import { independent, stack } from "@/lib/data";
import { getJobs } from "@/lib/content";
import { getProfile } from "@/lib/settings";
import { getSeo, ldJson } from "@/lib/seo";

const description =
  "About Sakebul Islam — full-stack developer in Dhaka (React, Next.js, Node.js, PostgreSQL), Mid-level Frontend Developer at Unlocklive IT Limited. 40+ ThemeForest templates, the EduFlow LMS full-stack product, and a B.Sc. in CSE from Dhaka International University.";

export const metadata: Metadata = {
  title: "About",
  description,
  alternates: { canonical: "/about" },
  openGraph: {
    type: "profile",
    url: "/about",
    title: "About — Sakebul Islam",
    description,
    firstName: "Sakebul",
    lastName: "Islam",
  },
  twitter: { card: "summary_large_image", title: "About — Sakebul Islam", description },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (iso: string) => {
  const [y, m] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

const services = [
  {
    icon: Code2,
    title: "Frontend engineering",
    text: "Production interfaces in React and Next.js — Figma to responsive, pixel-accurate pages, reusable components, and the loading, error and empty states real users hit.",
    tags: ["React", "Next.js", "TypeScript", "Tailwind"],
  },
  {
    icon: Layers,
    title: "Full-stack products",
    text: "End-to-end apps with authentication, payments, role-based dashboards and REST APIs, on Node and Express with MongoDB or PostgreSQL (Prisma).",
    tags: ["Node.js", "Express", "PostgreSQL", "Prisma", "MongoDB"],
  },
  {
    icon: LayoutTemplate,
    title: "Premium templates",
    text: "Multi-concept HTML and Next.js website templates sold on ThemeForest (Envato Market) — built to be clean, documented and easy for buyers to customise.",
    tags: ["Next.js", "JavaScript", "Figma", "Git"],
  },
];

const values = [
  { icon: Ruler, title: "Pixel-perfect, on purpose", text: "Spacing, type and timing matter. I compare against the design until it matches — then check it on a real phone." },
  { icon: Gauge, title: "Fast by default", text: "Small bundles, optimised images and cached data. A page that feels instant is part of the design." },
  { icon: Boxes, title: "Built to be reused", text: "Components with clear props and consistent patterns, so the next page is quicker than the last." },
  { icon: Users, title: "Easy to work with", text: "Clear updates, Git-based reviews and close work with designers and backend developers." },
  { icon: Workflow, title: "Always learning", text: "Right now: TypeScript in depth, scalable backends, Docker and production AI systems with RAG and agents." },
];

export default async function AboutPage() {
  const [jobs, profile, { siteUrl }] = await Promise.all([getJobs(), getProfile(), getSeo()]);
  const current = jobs.find((j) => j.end === null) ?? jobs[0];
  const first = [...jobs].sort((a, b) => a.start.localeCompare(b.start))[0];
  const timeline = [...jobs].sort((a, b) => b.start.localeCompare(a.start));

  const facts = [
    { label: "Role", value: current?.title ?? profile.role },
    { label: "Company", value: current?.company ?? "—" },
    { label: "Experience", value: first ? <Tenure start={first.start} /> : "—" },
    { label: "Based in", value: profile.location },
  ];

  // AboutPage whose main entity is the site-wide Person (#person, defined in the layout's graph),
  // with the education and the page's own portrait added on top.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["AboutPage", "ProfilePage"],
        "@id": `${siteUrl}/about#page`,
        url: `${siteUrl}/about`,
        name: "About — Sakebul Islam",
        description,
        inLanguage: "en",
        isPartOf: { "@id": `${siteUrl}/#website` },
        mainEntity: { "@id": `${siteUrl}/#person` },
        primaryImageOfPage: { "@id": `${siteUrl}/#portrait` },
      },
      {
        "@type": "Person",
        "@id": `${siteUrl}/#person`,
        name: profile.name,
        url: siteUrl,
        image: `${siteUrl}/me.png`,
        jobTitle: current?.title ?? profile.role,
        alumniOf: { "@type": "CollegeOrUniversity", name: "Dhaka International University", address: "Dhaka, Bangladesh" },
        hasCredential: {
          "@type": "EducationalOccupationalCredential",
          credentialCategory: "degree",
          name: "B.Sc. in Computer Science and Engineering",
          recognizedBy: { "@type": "CollegeOrUniversity", name: "Dhaka International University" },
        },
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      <main>
        {/* ── Intro ── */}
        <section className="page-glow mx-auto max-w-[1400px] px-5 pt-36 sm:px-8">
          <Breadcrumbs items={[{ label: "About" }]} />
          <div className="mt-8 grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="label">About · The person behind the pixels</p>
              <h1 className="mt-6 text-[clamp(2.8rem,7.5vw,7rem)] leading-[0.92] font-medium tracking-[-0.045em]">
                Hi, I&apos;m Sakebul. I <span className="serif text-volt">sweat the details.</span>
              </h1>
              <div className="mt-8 max-w-2xl space-y-5 text-lg leading-relaxed text-dim text-pretty">
                <p>
                  I&apos;m a <span className="text-paper">{current?.title ?? profile.role}</span> at{" "}
                  <span className="text-paper">{current?.company ?? "Unlocklive IT Limited"}</span> in Dhaka. I started with React and fell
                  in love with the craft of interfaces — the timing of an animation, the rhythm of a layout, the speed of a page.
                </p>
                <p>
                  Since then I&apos;ve built production UI for client products, more than 40 premium templates for ThemeForest, and full-stack
                  products like the EduFlow LMS. I grew up in Dinajpur, studied Computer Science in Dhaka, and I&apos;m still learning every week.
                </p>
              </div>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href="/contact" className="btn btn-primary btn-magnetic h-12 rounded-lg px-6">
                  Work with me <ArrowUpRight className="size-4" />
                </Link>
                <Link href="/work" className="btn btn-ghost h-12 rounded-lg px-5">
                  See my work
                </Link>
              </div>
            </div>

            <Reveal className="lg:col-span-5" delay={0.1}>
              <div className="relative mx-auto max-w-md">
                <div aria-hidden className="absolute -inset-y-6 inset-x-0 -z-10 rounded-[2rem] sm:-inset-x-6 bg-[radial-gradient(closest-side,rgba(212,255,63,.18),transparent)] blur-2xl" />
                <div className="tile relative overflow-hidden p-2">
                  <div className="relative aspect-square overflow-hidden rounded-[1.15rem] bg-ink-3">
                    <Image
                      src={me}
                      alt={`${profile.name}, ${current?.title ?? profile.role}`}
                      fill
                      priority
                      sizes="(min-width: 1024px) 28rem, 90vw"
                      className="object-cover"
                      placeholder="blur"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 px-4 py-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{profile.name}</p>
                      <p className="flex items-center gap-1.5 text-sm text-dim">
                        <MapPin className="size-3.5 shrink-0" /> {profile.location}
                      </p>
                    </div>
                    {profile.available && (
                      <span className="inline-flex shrink-0 items-center gap-2 rounded-md bg-volt/10 px-2.5 py-1 text-xs font-medium text-volt">
                        <span className="size-1.5 rounded-full bg-volt" /> Open to work
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Reveal>
          </div>

          <dl className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {facts.map((f, i) => (
              <Reveal key={f.label} delay={i * 0.05} className="rounded-xl border border-line bg-ink-2 p-5">
                <dt className="text-xs text-dim">{f.label}</dt>
                <dd className="mt-1 font-medium">{f.value}</dd>
              </Reveal>
            ))}
          </dl>
        </section>

        {/* ── What I do ── */}
        <section className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-8 md:pt-10">
          <SectionHead index="01" label="What I do" title={[<span key="1">Interfaces people</span>, <span key="2" className="serif text-volt">enjoy using.</span>]} />
          <div className="grid gap-4 md:grid-cols-3">
            {services.map(({ icon: Icon, title, text, tags }, i) => (
              <Reveal key={title} delay={i * 0.06} className="tile flex flex-col p-7">
                <span className="grid size-11 place-items-center rounded-lg bg-volt/10 text-volt">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-6 text-2xl font-medium tracking-tight">{title}</h3>
                <p className="mt-3 flex-1 leading-relaxed text-dim text-pretty">{text}</p>
                <ul className="mt-6 flex flex-wrap gap-2">
                  {tags.map((t) => (
                    <li key={t} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs text-dim">
                      <StackIcon name={t} className="size-3.5" /> {t}
                    </li>
                  ))}
                </ul>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ── Highlights ── */}
        <section className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-8 md:pt-10">
          <SectionHead
            index="02"
            label="Highlights"
            title={[<span key="1">A few things</span>, <span key="2">I&apos;m <span className="serif text-volt">proud of.</span></span>]}
          />
          <div className="grid gap-4 md:grid-cols-3">
            <Reveal className="md:col-span-2">
              <Link
                href="/work"
                className="group relative flex h-full min-h-[260px] flex-col justify-between overflow-hidden rounded-[1.5rem] bg-volt p-7 text-ink sm:p-9"
              >
                <p className="font-mono text-[0.72rem] tracking-[0.14em] uppercase">ThemeForest · Envato Market</p>
                <div className="flex items-end justify-between gap-6">
                  <div>
                    <p className="text-7xl leading-none font-medium tracking-tighter sm:text-8xl">40+</p>
                    <p className="mt-3 max-w-md text-lg leading-snug">
                      premium HTML and Next.js website templates — restaurants, agencies, SaaS, education and more.
                    </p>
                  </div>
                  <ArrowUpRight className="size-9 shrink-0 transition-transform duration-500 group-hover:rotate-45" />
                </div>
              </Link>
            </Reveal>
            <Reveal delay={0.06}>
              <Link href="/work" className="tile group flex h-full min-h-[260px] flex-col justify-between p-7 transition hover:border-paper/25">
                <div className="flex items-center justify-between">
                  <p className="label">Full-stack product</p>
                  <ArrowUpRight className="size-5 text-dim transition group-hover:rotate-45 group-hover:text-volt" />
                </div>
                <div>
                  <p className="text-3xl font-medium tracking-tight">
                    EduFlow <span className="serif text-iris">LMS</span>
                  </p>
                  <p className="mt-2 leading-relaxed text-dim">A full-stack learning management system, built as a CodeCanyon product.</p>
                </div>
              </Link>
            </Reveal>
            <Reveal delay={0.04} className="tile p-7 md:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-2xl">
                  <p className="label">{independent.when}</p>
                  <p className="mt-3 text-xl font-medium tracking-tight">{independent.title}</p>
                  <p className="mt-2 leading-relaxed text-dim text-pretty">{independent.summary}</p>
                </div>
                <Link href="/work" className="btn btn-ghost h-11 rounded-lg px-5">
                  Browse all projects <ArrowUpRight className="size-4" />
                </Link>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Experience timeline ── */}
        <section className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-8 md:pt-10">
          <SectionHead
            index="03"
            label="Experience"
            title={[<span key="1">Where I&apos;ve</span>, <span key="2" className="serif text-volt">been building.</span>]}
            aside={
              <Link href="/experience" className="inline-flex items-center gap-1.5 text-sm text-dim transition hover:text-volt">
                Full experience <ArrowUpRight className="size-4" />
              </Link>
            }
          />
          <ol className="relative ml-2 border-l border-line md:ml-[25%]">
            {timeline.map((j, i) => (
              <Reveal as="li" key={`${j.company}-${j.start}`} delay={i * 0.06} className="relative pb-10 pl-8">
                <span
                  aria-hidden
                  className={`absolute top-1.5 -left-[7px] size-3.5 rounded-full border-2 border-ink ${j.end === null ? "bg-volt shadow-[0_0_0_6px_rgba(212,255,63,.15)]" : "bg-dim"}`}
                />
                <p className="font-mono text-xs text-dim">
                  {month(j.start)} — {j.end ? month(j.end) : "Present"}
                </p>
                <h3 className="mt-2 text-2xl font-medium tracking-tight">{j.title}</h3>
                <p className="mt-1 text-dim">
                  {j.company} · {j.type} · {j.mode}
                </p>
                <p className="mt-3 max-w-2xl leading-relaxed text-dim text-pretty">{j.summary}</p>
              </Reveal>
            ))}
            <Reveal as="li" delay={0.1} className="relative pl-8">
              <span aria-hidden className="absolute top-1.5 -left-[7px] size-3.5 rounded-full border-2 border-ink bg-iris" />
              <p className="font-mono text-xs text-dim">{independent.when}</p>
              <h3 className="mt-2 text-2xl font-medium tracking-tight">{independent.title}</h3>
              <p className="mt-3 max-w-2xl leading-relaxed text-dim text-pretty">{independent.summary}</p>
            </Reveal>
          </ol>
        </section>

        {/* ── Stack ── */}
        <section className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-8 md:pt-10">
          <SectionHead
            index="04"
            label="Toolbox"
            title={[<span key="1">The tools I</span>, <span key="2" className="serif text-volt">reach for.</span>]}
            aside={<p className="text-xs text-dim">Hover to colorize</p>}
          />
          <Reveal className="tile p-5 sm:p-7">
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-9">
              {stack.map((s) => (
                <li
                  key={s}
                  className="group/i flex flex-col items-center gap-2 rounded-2xl border border-line px-2 py-4 text-center transition hover:border-paper/25 hover:bg-ink-3"
                >
                  <span className="brand-ic text-dim transition-colors group-hover/i:text-[var(--brand)]" style={{ ["--c" as string]: stackIcons[s]?.color }}>
                    <StackIcon name={s} className="size-7" />
                  </span>
                  <span className="text-[0.7rem] text-dim">{s}</span>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        {/* ── Values + education ── */}
        <section className="mx-auto max-w-[1400px] px-5 py-28 sm:px-8">
          <SectionHead
            index="05"
            label="How I work"
            title={[<span key="1">Principles I</span>, <span key="2" className="serif text-volt">build by.</span>]}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {values.map(({ icon: Icon, title, text }, i) => (
              <Reveal key={title} delay={(i % 3) * 0.06} className="rounded-xl border border-line bg-ink-2 p-6">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-md bg-volt/10 text-volt">
                    <Icon className="size-5" />
                  </span>
                  <span className="font-mono text-xs text-dim">0{i + 1}</span>
                </div>
                <h3 className="mt-5 text-lg font-medium tracking-tight">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-dim">{text}</p>
              </Reveal>
            ))}
            <Reveal delay={0.12} className="tile dot-grid relative overflow-hidden p-6">
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-md bg-iris/15 text-iris">
                  <GraduationCap className="size-5" />
                </span>
                <span className="label">Education</span>
              </div>
              <h3 className="mt-5 text-lg font-medium tracking-tight">B.Sc. in Computer Science &amp; Engineering</h3>
              <p className="mt-2 text-sm leading-relaxed text-dim">Dhaka International University · Dhaka, Bangladesh</p>
              <p className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs text-volt">
                <Sparkles className="size-3.5" /> {"// fundamentals first"}
              </p>
            </Reveal>
          </div>
        </section>

        <CtaBanner
          title={
            <>
              Like how I work? <span className="serif text-volt">Let&apos;s talk.</span>
            </>
          }
        />
      </main>
    </>
  );
}
