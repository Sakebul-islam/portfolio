import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, ArrowUpRight, Check, Code2, Gauge, Layers, PenTool, Plus, type LucideIcon } from "lucide-react";
import Breadcrumbs from "@/components/Breadcrumbs";
import CtaBanner from "@/components/CtaBanner";
import { Reveal, SectionHead } from "@/components/Reveal";
import { StackIcon } from "@/components/StackIcon";
import { faqs, services, steps } from "@/lib/services";
import { getSeo, ldJson } from "@/lib/seo";
import { getProfile } from "@/lib/settings";

const description =
  "Services by Sakebul Islam, a full-stack developer (React, Next.js, Node.js) in Dhaka: Next.js and React development, Figma to code, full-stack apps and SaaS, and landing pages with speed and SEO work. Remote, worldwide.";

export const metadata: Metadata = {
  title: "Services",
  description,
  alternates: { canonical: "/services" },
  openGraph: { url: "/services", title: "Services — Sakebul Islam", description },
  twitter: { card: "summary_large_image", title: "Services — Sakebul Islam", description },
};

const ICONS: Record<string, LucideIcon> = {
  "nextjs-react": Code2,
  "figma-to-code": PenTool,
  "full-stack-saas": Layers,
  "landing-speed-seo": Gauge,
};

/** "**bold** text" → text with the starred parts bold (no HTML is parsed). */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/\*\*(.+?)\*\*/g).map((p, i) =>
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

const plain = (s: string) => s.replace(/\*\*/g, "");

export default async function ServicesPage() {
  const [{ siteUrl }, profile] = await Promise.all([getSeo(), getProfile()]);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ItemList",
        name: "Services",
        url: `${siteUrl}/services`,
        itemListElement: services.map((s, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "Service",
            "@id": `${siteUrl}/services#${s.slug}`,
            name: s.title,
            description: `${s.lead} ${s.text}`,
            serviceType: s.title,
            areaServed: "Worldwide",
            provider: { "@type": "Person", "@id": `${siteUrl}/#person`, name: profile.name, url: siteUrl },
          },
        })),
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      <main>
        {/* ── Intro ── */}
        <section className="page-glow mx-auto max-w-[1400px] px-5 pt-36 sm:px-8">
          <Breadcrumbs items={[{ label: "Services" }]} />
          <p className="label mt-8">Services · Remote, worldwide</p>
          <h1 className="mt-6 max-w-5xl text-[clamp(2.8rem,7.5vw,7rem)] leading-[0.92] font-medium tracking-[-0.045em]">
            Ideas into fast, <span className="serif text-volt">finished</span> products.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-dim text-pretty">
            I build websites and web apps with React and Next.js — from a Figma file or a rough idea to a fast, accessible product
            that&apos;s live and easy to grow.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/contact" className="btn btn-primary h-12 rounded-full px-6">
              Get a quote <ArrowUpRight className="size-4" />
            </Link>
            <Link href="/work" className="btn btn-ghost h-12 rounded-full px-6">
              See my work <ArrowRight className="size-4" />
            </Link>
          </div>

          {/* Quick jump to each service */}
          <nav aria-label="Services on this page" className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((s, i) => {
              const Icon = ICONS[s.slug] ?? Code2;
              return (
                <Reveal key={s.slug} delay={i * 0.05}>
                  <a
                    href={`#${s.slug}`}
                    className="group flex h-full items-start gap-3 rounded-xl border border-line bg-ink-2 p-5 transition hover:border-paper/25"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-volt/10 text-volt">
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="font-mono text-xs text-dim">0{i + 1}</span>
                      <span className="mt-0.5 block font-medium">{s.title}</span>
                    </span>
                  </a>
                </Reveal>
              );
            })}
          </nav>
        </section>

        {/* ── Services ── */}
        <section className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-8 md:pt-10">
          <SectionHead
            index="01"
            label="What I offer"
            title={[<span key="1">Four ways</span>, <span key="2">I can <span className="serif text-volt">help.</span></span>]}
          />
          <div className="space-y-4">
            {services.map((s, i) => {
              const Icon = ICONS[s.slug] ?? Code2;
              return (
                <Reveal key={s.slug}>
                  <article id={s.slug} className="tile relative scroll-mt-28 overflow-hidden">
                    <div className="grid lg:grid-cols-12">
                      <div className="border-b border-line p-7 sm:p-10 lg:col-span-5 lg:border-r lg:border-b-0">
                        <div className="flex items-center justify-between">
                          <span className="grid size-12 place-items-center rounded-xl bg-volt/10 text-volt">
                            <Icon className="size-6" />
                          </span>
                          <span className="font-mono text-sm text-dim">0{i + 1} / 0{services.length}</span>
                        </div>
                        <h2 className="mt-8 text-3xl leading-[1.05] font-medium tracking-tight sm:text-4xl">{s.title}</h2>
                        <p className="mt-3 text-lg leading-snug font-medium tracking-tight text-volt">{s.lead}</p>
                        <p className="mt-5 leading-relaxed text-dim text-pretty">{s.text}</p>
                        <Link href="/contact" className="btn btn-primary mt-8 h-11 rounded-full px-5 text-sm">
                          Get a quote <ArrowUpRight className="size-4" />
                        </Link>
                      </div>

                      <div className="p-7 sm:p-10 lg:col-span-7">
                        <p className="label">What you get</p>
                        <ul className="mt-4 divide-y divide-line border-y border-line">
                          {s.includes.map((item) => (
                            <li key={item} className="flex gap-4 py-4">
                              <Check aria-hidden className="mt-1 size-4 shrink-0 text-volt" />
                              <span className="leading-relaxed text-paper/80">
                                <Rich text={item} />
                              </span>
                            </li>
                          ))}
                        </ul>

                        <div className="mt-8 grid gap-8 sm:grid-cols-2">
                          <div>
                            <p className="label">Tools</p>
                            <ul className="mt-3 flex flex-wrap gap-2">
                              {s.stack.map((t) => (
                                <li key={t} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm text-paper/80">
                                  <StackIcon name={t} className="size-3.5" /> {t}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="label">Proof</p>
                            <ul className="mt-3 space-y-2">
                              {s.proof.map((p) => (
                                <li key={p.href + p.label}>
                                  <Link href={p.href} className="group inline-flex items-center gap-1.5 text-sm text-paper/80 transition hover:text-paper">
                                    <span className="underline decoration-line underline-offset-4 group-hover:decoration-paper/40">{p.label}</span>
                                    <ArrowUpRight aria-hidden className="size-3.5 text-dim transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* ── Process ── */}
        <section className="mx-auto max-w-[1400px] px-5 pt-8 sm:px-8 md:pt-10">
          <SectionHead
            index="02"
            label="How we'll work"
            title={[<span key="1">Simple, clear,</span>, <span key="2" className="serif text-volt">no surprises.</span>]}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, i) => (
              <Reveal key={step.title} delay={i * 0.06} className="tile flex flex-col p-7">
                <span className="font-mono text-sm text-volt">Step 0{i + 1}</span>
                <h3 className="mt-6 text-2xl font-medium tracking-tight">{step.title}</h3>
                <p className="mt-3 leading-relaxed text-dim text-pretty">{step.text}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ── FAQ ── */}
        <section className="mx-auto max-w-[1400px] px-5 pt-8 pb-16 sm:px-8 md:pt-10 md:pb-20">
          <SectionHead
            index="03"
            label="FAQ"
            title={[<span key="1">Questions,</span>, <span key="2" className="serif text-volt">answered.</span>]}
          />
          <div className="divide-y divide-line border-y border-line">
            {faqs.map((f) => (
              <details key={f.q} className="group py-2">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-medium tracking-tight [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <Plus aria-hidden className="size-5 shrink-0 text-dim transition group-open:rotate-45" />
                </summary>
                <p className="max-w-3xl pb-5 leading-relaxed text-dim text-pretty">{plain(f.a)}</p>
              </details>
            ))}
          </div>
        </section>

        <CtaBanner
          eyebrow="Start a project"
          title={
            <>
              Have something to build? <span className="serif text-volt">Let&apos;s talk.</span>
            </>
          }
          text="Tell me what you need and when. I usually reply within 24 hours with questions or a quote."
        />
      </main>
    </>
  );
}
