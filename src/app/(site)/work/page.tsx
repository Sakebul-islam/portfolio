import CtaBanner from "@/components/CtaBanner";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { ProjectList } from "@/components/Work";
import ContactDrawer from "@/components/ContactDrawer";
import { getWorkProjects } from "@/lib/content";
import { projectKind } from "@/lib/data";
import { getSeo, ldJson } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Work",
  description:
    "Every project by Sakebul Islam — full-stack Next.js and Node.js web apps plus premium HTML and Next.js website templates sold on ThemeForest, each with a live preview.",
  alternates: { canonical: "/work" },
};

export default async function WorkPage() {
  const [projects, { siteUrl }] = await Promise.all([getWorkProjects(), getSeo()]);
  const abs = (src: string) => (src.startsWith("/") ? `${siteUrl}${src}` : src);
  const nextjs = projects.filter((p) => projectKind(p) === "nextjs").length;
  const html = projects.filter((p) => projectKind(p) === "html").length;
  const apps = projects.length - nextjs - html;

  // schema.org CollectionPage → ItemList of CreativeWork: lets search engines and AI assistants list and
  // attribute every project (the site-wide graph only carries the home page's top five).
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${siteUrl}/work#page`,
    url: `${siteUrl}/work`,
    name: "Work — Sakebul Islam",
    description: metadata.description,
    inLanguage: "en",
    isPartOf: { "@id": `${siteUrl}/#website` },
    author: { "@id": `${siteUrl}/#person` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: projects.length,
      itemListElement: projects.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "CreativeWork",
          "@id": `${siteUrl}/work#${p.slug}`,
          name: p.title,
          headline: p.tag,
          description: p.desc,
          image: abs(p.image),
          ...(p.live && { url: p.live }),
          ...(p.preview && { sameAs: p.preview }),
          ...(p.client && { codeRepository: p.client }),
          keywords: p.stack.join(", "),
          creator: { "@id": `${siteUrl}/#person` },
        },
      })),
    },
  };

  const counts = [
    apps && `${apps} web app${apps === 1 ? "" : "s"}`,
    html && `${html} HTML template${html === 1 ? "" : "s"}`,
    nextjs && `${nextjs} Next.js template${nextjs === 1 ? "" : "s"}`,
  ].filter(Boolean);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      <main>
        <section className="page-glow mx-auto max-w-[1400px] px-5 pt-36 sm:px-8">
          <Breadcrumbs items={[{ label: "Work" }]} />
          <p className="label mt-8">
            Work · {projects.length} project{projects.length === 1 ? "" : "s"}
          </p>
          <h1 className="mt-6 max-w-5xl text-[clamp(2.8rem,7.5vw,7rem)] leading-[0.92] font-medium tracking-[-0.045em]">
            Everything I&apos;ve <span className="serif text-volt">shipped.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-dim text-pretty">
            Full-stack web apps and the premium HTML &amp; Next.js templates I build for ThemeForest — each one with a live preview.
          </p>
          {counts.length > 1 && <p className="mt-4 font-mono text-sm text-dim">{counts.join(" · ")}</p>}
        </section>

        <section aria-label="Projects" className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8">
          {/* First batch rendered here; the rest streams in while scrolling (loadWorkPage). */}
          <ProjectList initial={projects.slice(0, 6)} counts={{ all: projects.length, fullstack: apps, nextjs, html }} />
        </section>

        <ContactDrawer />

        <CtaBanner
          title={
            <>
              Need a site like <span className="serif text-volt">these?</span>
            </>
          }
        />
      </main>
    </>
  );
}
