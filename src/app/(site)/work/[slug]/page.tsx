import CtaBanner from "@/components/CtaBanner";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, Eye, Lightbulb } from "lucide-react";
import { Rich } from "@/components/Work";
import { SiGithub } from "react-icons/si";
import { canOptimize } from "@/lib/images";
import { getProjectDetail, getProjects, getWorkProjects, readingMinutes } from "@/lib/content";
import Markdown from "@/components/Markdown";
import ContactDrawer, { AskAboutButton } from "@/components/ContactDrawer";
import { getSeo, ldJson } from "@/lib/seo";

// Pre-render a detail page for every visible project (with its case study, if it has one).
// Cache Components needs at least one entry, so a placeholder is returned (and 404s) when there are none.
export async function generateStaticParams() {
  const projects = await getProjects();
  return projects.length ? projects.map((p) => ({ slug: p.slug })) : [{ slug: "__placeholder__" }];
}

const isThemeForest = (url: string) => /^https:\/\/(www\.)?themeforest\.net\//.test(url);

export async function generateMetadata({ params }: PageProps<"/work/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const study = await getProjectDetail(slug);
  if (!study) return { title: "Not found" };
  const { project: p } = study;
  const title = study.content ? `${p.title} — case study` : `${p.title} — ${p.role || p.tag}`;
  return {
    title,
    description: p.desc,
    keywords: p.stack,
    alternates: { canonical: `/work/${p.slug}` },
    openGraph: { type: "article", url: `/work/${p.slug}`, title, description: p.desc, modifiedTime: study.updatedAt, images: [p.image] },
    twitter: { card: "summary_large_image", title, description: p.desc, images: [p.image] },
  };
}

async function ProjectDetailPage({ params }: Pick<PageProps<"/work/[slug]">, "params">) {
  const { slug } = await params;
  const study = await getProjectDetail(slug);
  if (!study) notFound();
  const { project: p, content } = study;

  // Previous / next follow /work's order (best sellers first).
  const [{ siteUrl }, others] = await Promise.all([getSeo(), getWorkProjects()]);
  const i = others.findIndex((x) => x.slug === p.slug);
  const prev = i > 0 ? others[i - 1] : null;
  const next = i >= 0 && i < others.length - 1 ? others[i + 1] : null;

  const url = `${siteUrl}/work/${p.slug}`;
  const image = p.image.startsWith("/") ? `${siteUrl}${p.image}` : p.image;
  const minutes = content ? readingMinutes(content) : 0;
  const liveLabel = isThemeForest(p.live) ? "View on ThemeForest" : "Live site";

  // The project itself (same @id as on /work), plus the case study article about it when there is one.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CreativeWork",
        "@id": `${siteUrl}/work#${p.slug}`,
        name: p.title,
        headline: p.tag,
        description: p.desc,
        image,
        ...(p.live && { url: p.live }),
        ...(p.preview && { sameAs: p.preview }),
        ...(p.client && { codeRepository: p.client }),
        keywords: p.stack.join(", "),
        creator: { "@id": `${siteUrl}/#person` },
      },
      ...(content
        ? [
          {
            "@type": "Article",
            "@id": `${url}#article`,
            url,
            mainEntityOfPage: url,
            headline: `${p.title} — case study`,
            description: p.desc,
            image,
            inLanguage: "en",
            datePublished: study.createdAt,
            dateModified: study.updatedAt,
            timeRequired: `PT${minutes}M`,
            wordCount: content.trim().split(/\s+/).length,
            about: { "@id": `${siteUrl}/work#${p.slug}` },
            author: { "@id": `${siteUrl}/#person` },
            publisher: { "@id": `${siteUrl}/#person` },
            isPartOf: { "@id": `${siteUrl}/#website` },
          },
          ]
        : []),
    ],
  };

  return (
    <main className="page-glow px-5 pt-32 sm:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      <article>
        <header className="mx-auto max-w-5xl">
          <Breadcrumbs items={[{ label: "Work", href: "/work" }, { label: p.title }]} />
          <p className="label mt-10">
            {content ? `Case study · ${p.role} · ${minutes} min read` : [p.role, (p.sales ?? 0) > 0 && `${p.sales} sales on ThemeForest`].filter(Boolean).join(" · ")}
          </p>
          <h1 className="mt-5 text-[clamp(2.6rem,6.5vw,6rem)] leading-[0.95] font-medium tracking-[-0.045em]">{p.title}</h1>
          <p className="accent-text mt-3 text-xl leading-snug font-medium tracking-tight sm:text-2xl" style={{ "--accent": p.accent } as React.CSSProperties}>
            {p.tag}
          </p>
          <p className="mt-6 max-w-3xl text-xl leading-relaxed text-dim text-pretty">{p.desc}</p>

          <div className="mt-8 flex flex-wrap gap-1.5">
            {p.stack.map((s) => (
              <span key={s} className="rounded-full border border-line px-2.5 py-1 text-xs font-medium text-paper/80">
                {s}
              </span>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap gap-2">
            {p.live && (
              <a href={p.live} target="_blank" rel="noopener noreferrer" className="btn btn-light h-11 rounded-full px-5 text-sm">
                {liveLabel} <ArrowUpRight className="size-4" />
              </a>
            )}
            {p.preview && (
              <a href={p.preview} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-11 rounded-full px-5 text-sm">
                <Eye aria-hidden className="size-4" /> Live preview
              </a>
            )}
            {p.client && (
              <a href={p.client} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-11 rounded-full px-5 text-sm">
                <SiGithub aria-hidden className="size-4" /> {p.server ? "Client code" : "Code"}
              </a>
            )}
            {p.server && (
              <a href={p.server} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-11 rounded-full px-5 text-sm">
                <SiGithub aria-hidden className="size-4" /> Server code
              </a>
            )}
            <AskAboutButton project={`${p.title} (${p.role})`} className="h-11 px-5" />
          </div>
        </header>

        <div className="relative mx-auto mt-12 max-w-5xl overflow-hidden rounded-[1.75rem] border border-line bg-ink-2">
          <div className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(70% 60% at 50% 100%, ${p.accent}55, transparent 70%)` }} />
          <div className="relative aspect-[16/10]">
            <Image
              src={p.image}
              unoptimized={!canOptimize(p.image)}
              alt={`${p.title} — ${p.tag}`}
              fill
              preload
              sizes="(min-width:1024px) 1024px, 100vw"
              className="object-contain p-6 sm:p-10"
            />
          </div>
        </div>

        {p.features.length > 0 && (
          <section aria-label="At a glance" className="mx-auto mt-12 max-w-3xl rounded-2xl border border-line bg-ink-2 p-6">
            <p className="label mb-4">At a glance</p>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {p.features.map((f) => (
                <li key={f} className="flex gap-3">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full" style={{ background: p.accent }} />
                  {f}
                </li>
              ))}
            </ul>
          </section>
        )}

        {!!p.learned?.length && (
          <section aria-labelledby="learned" className="mx-auto mt-6 max-w-3xl rounded-2xl border border-line bg-ink-2 p-6">
            <h2 id="learned" className="label mb-4 inline-flex items-center gap-2">
              <Lightbulb aria-hidden className="size-3.5" style={{ color: p.accent }} /> What I learned
            </h2>
            <ol className="space-y-3 text-[0.95rem] leading-relaxed text-paper/80">
              {p.learned.map((l, i) => (
                <li key={l} className="flex gap-4">
                  <span className="font-mono text-sm text-dim">0{i + 1}</span>
                  <span>
                    <Rich text={l} />
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {content && (
          <div className="mx-auto mt-12 max-w-3xl">
            <Markdown className="prose-lg">{content}</Markdown>
          </div>
        )}
      </article>

      <nav className="mx-auto mt-16 grid max-w-3xl gap-4 sm:grid-cols-2" aria-label="More projects">
        {prev ? (
          <Link href={`/work/${prev.slug}`} className="group rounded-xl border border-line bg-ink-2 p-5 transition hover:-translate-y-0.5 hover:border-volt/40">
            <span className="flex items-center gap-1.5 text-xs text-dim">
              <ArrowLeft className="size-3.5" /> Previous project
            </span>
            <span className="mt-2 block font-medium group-hover:text-volt">{prev.title}</span>
          </Link>
        ) : (
          <Link href="/work" className="group rounded-xl border border-line bg-ink-2 p-5 transition hover:-translate-y-0.5 hover:border-volt/40">
            <span className="flex items-center gap-1.5 text-xs text-dim">
              <ArrowLeft className="size-3.5" /> Back
            </span>
            <span className="mt-2 block font-medium group-hover:text-volt">All work</span>
          </Link>
        )}
        {next && (
          <Link href={`/work/${next.slug}`} className="group rounded-xl border border-line bg-ink-2 p-5 text-right transition hover:-translate-y-0.5 hover:border-volt/40">
            <span className="flex items-center justify-end gap-1.5 text-xs text-dim">
              Next project <ArrowRight className="size-3.5" />
            </span>
            <span className="mt-2 block font-medium group-hover:text-volt">{next.title}</span>
          </Link>
        )}
      </nav>

      <ContactDrawer />

      <div className="mt-24 -mx-5 sm:-mx-8">
        <CtaBanner
          eyebrow="Like how I work?"
          title={
            <>
              Let&apos;s build something <span className="serif text-volt">together.</span>
            </>
          }
        />
      </div>
    </main>
  );
}

function CaseStudySkeleton() {
  return (
    <main className="px-5 pt-32 sm:px-8">
      <div className="mx-auto max-w-5xl animate-pulse space-y-5">
        <div className="h-4 w-40 rounded bg-ink-3" />
        <div className="h-16 w-2/3 rounded-lg bg-ink-3" />
        <div className="h-6 w-1/2 rounded bg-ink-3" />
        <div className="aspect-[16/10] w-full rounded-[1.75rem] bg-ink-2" />
      </div>
    </main>
  );
}

export default function CaseStudyPage({ params }: PageProps<"/work/[slug]">) {
  return (
    <Suspense fallback={<CaseStudySkeleton />}>
      <ProjectDetailPage params={params} />
    </Suspense>
  );
}
