import "server-only";
import { safeHttpsUrl } from "./feeds";

/**
 * Openly licensed photos for auto-blog posts, found with Openverse (WordPress's open search over
 * 800M+ CC / public-domain images — no account or key). The pipeline copies the chosen photo into
 * Cloudinary and the post only ever uses that copy, with a credit line for the creator and license.
 */
export type WebImage = {
  url: string;
  title: string;
  creator: string;
  landing: string;
  license: string;
  licenseVersion: string;
  licenseUrl: string;
  width: number;
  height: number;
  /** Openverse's tags for the photo (helps pick one that fits the article). */
  tags: string[];
};

/** Most permissive first. Only licenses that allow commercial use without a "no derivatives" clause. */
const LICENSE_RANK: Record<string, number> = { cc0: 0, pdm: 0, by: 1, "by-sa": 2 };

type OpenverseResult = {
  url?: string;
  title?: string;
  creator?: string;
  foreign_landing_url?: string;
  license?: string;
  license_version?: string;
  license_url?: string;
  width?: number;
  height?: number;
  mature?: boolean;
  tags?: { name?: string }[];
};

/**
 * Wide, large, commercially usable photos for a search phrase — in Openverse's RELEVANCE order (the most
 * relevant first; re-sorting by license or size would bury the photos that actually match).
 * Openverse is sometimes slow, so a timed-out search is retried once.
 */
export async function findWebImages(query: string, limit = 12): Promise<WebImage[]> {
  try {
    return await searchOpenverse(query, limit);
  } catch (err) {
    if (!/abort|timeout|fetch failed|HTTP 5/i.test(String((err as Error).message))) throw err;
    return searchOpenverse(query, limit);
  }
}

async function searchOpenverse(query: string, limit: number): Promise<WebImage[]> {
  const u = new URL("https://api.openverse.org/v1/images/");
  u.searchParams.set("q", query.slice(0, 100));
  u.searchParams.set("license_type", "commercial,modification");
  u.searchParams.set("aspect_ratio", "wide");
  u.searchParams.set("mature", "false");
  u.searchParams.set("page_size", "20"); // the most Openverse allows without an account
  const res = await fetch(u, { headers: { accept: "application/json", "user-agent": "portfolio-autoblog/1.0" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Openverse HTTP ${res.status}`);
  const data = (await res.json()) as { results?: OpenverseResult[] };
  return (data.results ?? [])
    .filter((r) => r.url?.startsWith("https://") && !r.mature && (r.license ?? "") in LICENSE_RANK && (r.width ?? 0) >= 900 && (r.height ?? 0) >= 450)
    .flatMap((r) => {
      const url = safeHttpsUrl(r.url!);
      if (!url) return [];
      return [
        {
          url,
          title: clean(r.title) || "Untitled",
          // A creator "name" like "https://evil.example" would become a clickable link in Markdown.
          creator: clean(r.creator).replace(/\b(?:https?:\/\/|www\.)/gi, "") || "Unknown",
          landing: safeHttpsUrl(r.foreign_landing_url ?? "") ?? url,
          license: r.license!,
          licenseVersion: (r.license_version ?? "").replace(/[^0-9.]/g, "").slice(0, 8),
          licenseUrl: safeHttpsUrl(r.license_url ?? "") ?? "https://creativecommons.org/licenses/",
          width: r.width ?? 0,
          height: r.height ?? 0,
          tags: (r.tags ?? []).map((t) => clean(t.name)).filter(Boolean).slice(0, 8),
        },
      ];
    })
    .slice(0, limit);
}

/** Text that's safe inside a Markdown link label / alt text. */
const clean = (s?: string) => (s ?? "").replace(/[[\]()*_`<>|\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);

export function licenseLabel(img: Pick<WebImage, "license" | "licenseVersion">) {
  if (img.license === "cc0") return "CC0";
  if (img.license === "pdm") return "Public Domain Mark";
  return `CC ${img.license.toUpperCase()} ${img.licenseVersion}`.trim();
}

/** "*Cover photo: “Title” by Creator · CC BY 2.0, via Openverse.*" (with links). */
export function creditLine(what: string, img: WebImage) {
  return `*${what}: [“${img.title}”](${img.landing}) by ${img.creator} · [${licenseLabel(img)}](${img.licenseUrl}), via Openverse.*`;
}
