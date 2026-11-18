import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getJobs, getProjects, TAGS } from "./content";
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
  cacheLife("hours");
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
  cacheLife("hours");
  cacheTag(SETTINGS_TAG, TAGS.jobs, TAGS.projects);
  const [seo, profile, jobs, projects] = await Promise.all([getSeo(), getProfile(), getJobs(), getProjects()]);
  return buildGraph(seo, profile, jobs, projects);
}

function buildGraph(seo: Seo, profile: SiteProfile, jobs: Awaited<ReturnType<typeof getJobs>>, projects: Awaited<ReturnType<typeof getProjects>>) {
  const url = seo.siteUrl;
  const current = jobs.find((j) => j.end === null) ?? jobs[0];
  const [city, country] = profile.location.split(",").map((s) => s.trim());
  const personId = `${url}/#person`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": personId,
        name: profile.name,
        url,
        image: `${url}/me.png`,
        email: `mailto:${profile.email}`,
        jobTitle: current?.title ?? profile.role,
        description: seo.description,
        ...(current && {
          worksFor: { "@type": "Organization", name: current.company, address: current.location },
        }),
        address: { "@type": "PostalAddress", addressLocality: city, addressCountry: country ?? "Bangladesh" },
        homeLocation: { "@type": "Place", name: "Dinajpur Sadar, Dinajpur, Bangladesh" },
        knowsAbout: [...stack, "Frontend development", "Web performance", "UI animation", "AI-driven software engineering"],
        knowsLanguage: ["en", "bn"],
        sameAs: profile.socials.map((s) => s.href),
        hasOccupation: {
          "@type": "Occupation",
          name: current?.title ?? profile.role,
          occupationLocation: { "@type": "City", name: city },
          skills: stack.join(", "),
        },
        ...(projects.length && {
          owns: projects.map((p) => ({
            "@type": "CreativeWork",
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
      },
    ],
  };
}

/** Safe JSON for a <script type="application/ld+json"> tag. */
export const ldJson = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
