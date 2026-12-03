import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getFeaturedProjects, getJobs, getSiteUpdatedAt, TAGS } from "./content";
import { SETTINGS_TAG, getProfile, getSettings, type SiteProfile } from "./settings";
import { stack } from "./data";

export type Seo = {
  siteUrl: string;
  title: string;
  description: string;
  keywords: string[];
  google: string;
  bing: string;
};

/** SEO settings from Admin → Settings → SEO (cached; refreshed on save). */
export async function getSeo(): Promise<Seo> {
  "use cache";
  cacheLife("content");
  cacheTag(SETTINGS_TAG);
  const s = await getSettings(["seo.siteUrl", "seo.title", "seo.description", "seo.keywords", "seo.googleVerification", "seo.bingVerification"]);
  return {
    siteUrl: (s["seo.siteUrl"] || "https://sakebul.com").replace(/\/+$/, ""),
    title: s["seo.title"],
    description: s["seo.description"],
    keywords: s["seo.keywords"].split(",").map((k) => k.trim()).filter(Boolean),
    google: s["seo.googleVerification"],
    bing: s["seo.bingVerification"],
  };
}

/**
 * schema.org graph for the whole site: Person (you), WebSite and ProfilePage.
 * This is what Google's Knowledge Graph and AI assistants use to understand who you are.
 */
export async function siteJsonLd() {
  "use cache";
  cacheLife("content");
  cacheTag(SETTINGS_TAG, TAGS.jobs, TAGS.projects);
  const [seo, profile, jobs, projects, site] = await Promise.all([getSeo(), getProfile(), getJobs(), getFeaturedProjects(), getSiteUpdatedAt()]);
  return buildGraph(seo, profile, jobs, projects, site.home);
}

function buildGraph(
  seo: Seo,
  profile: SiteProfile,
  jobs: Awaited<ReturnType<typeof getJobs>>,
  projects: Awaited<ReturnType<typeof getFeaturedProjects>>,
  updatedAt: string | null,
) {
  const url = seo.siteUrl;
  const current = jobs.find((j) => j.end === null) ?? jobs[0];
  const [city, country] = profile.location.split(",").map((s) => s.trim());
  const personId = `${url}/#person`;
  const [givenName, ...rest] = profile.name.trim().split(/\s+/);
  // Every profile that is really you — the same person everywhere is what lets Google build a Knowledge Panel.
  const sameAs = [...new Set([...profile.socials.map((s) => s.href), ...profile.otherProfiles])];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": personId,
        name: profile.name,
        ...(rest.length && { givenName, familyName: rest.join(" ") }),
        url,
        mainEntityOfPage: { "@id": `${url}/#profile` },
        image: { "@type": "ImageObject", "@id": `${url}/#portrait`, url: `${url}/me.png`, caption: profile.name },
        email: `mailto:${profile.email}`,
        jobTitle: current?.title ?? profile.role,
        description: seo.description,
        ...(current && {
          worksFor: {
            "@type": "Organization",
            name: current.company,
            address: current.location,
            ...(profile.employerUrl && { url: profile.employerUrl, sameAs: [profile.employerUrl] }),
          },
        }),
        address: { "@type": "PostalAddress", addressLocality: city, addressCountry: country ?? "Bangladesh" },
        nationality: { "@type": "Country", name: country ?? "Bangladesh" },
        homeLocation: { "@type": "Place", name: "Dinajpur Sadar, Dinajpur, Bangladesh" },
        knowsAbout: [...stack, "Full-stack development", "Frontend development", "Backend development", "Web performance", "UI animation", "AI-driven software engineering"],
        knowsLanguage: ["en", "bn"],
        sameAs,
        hasOccupation: {
          "@type": "Occupation",
          name: current?.title ?? profile.role,
          occupationLocation: { "@type": "City", name: city },
          skills: stack.join(", "),
        },
        ...(projects.length && {
          // The home page's top projects (every page carries this graph); /work lists them all.
          owns: projects.map((p) => ({
            "@type": "CreativeWork",
            "@id": `${url}/work#${p.slug}`,
            name: p.title,
            description: p.desc,
            url: p.live || undefined,
            codeRepository: p.client || undefined,
          })),
        }),
      },
      {
        "@type": "WebSite",
        "@id": `${url}/#website`,
        url,
        name: `${profile.name} — Portfolio`,
        description: seo.description,
        inLanguage: "en",
        publisher: { "@id": personId },
        author: { "@id": personId },
      },
      {
        "@type": "ProfilePage",
        "@id": `${url}/#profile`,
        url,
        name: seo.title,
        mainEntity: { "@id": personId },
        isPartOf: { "@id": `${url}/#website` },
        primaryImageOfPage: { "@id": `${url}/#portrait` },
        ...(updatedAt && { dateModified: updatedAt }),
      },
    ],
  };
}

/** Safe JSON for a <script type="application/ld+json"> tag. */
export const ldJson = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
