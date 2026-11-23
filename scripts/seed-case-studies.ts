/**
 * One-off: loads the first case study drafts (scripts/case-studies/<slug>.md) into the projects table,
 * and adds the portfolio itself (slug "sakebul-com") as a hidden project if it isn't there yet.
 *
 *   npx tsx --conditions=react-server scripts/seed-case-studies.ts            # dry run
 *   npx tsx --conditions=react-server scripts/seed-case-studies.ts --apply    # writes
 *
 * Idempotent and safe: a project that already has a case study is never overwritten (edit those in
 * Admin → Projects). Uses DATABASE_URL and SETTINGS_ENCRYPTION_KEY (Cloudinary keys) from .env.local.
 */
import { readFileSync, readdirSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const APPLY = process.argv.includes("--apply");
const DIR = "scripts/case-studies";

/** The portfolio as a project (its case study is sakebul-com.md). */
const PORTFOLIO = {
  slug: "sakebul-com",
  title: "sakebul.com",
  tag: "This portfolio · a Next.js 16 product with its own CMS",
  role: "Full-stack · Next.js",
  description:
    "My portfolio, built like a product: Next.js 16 with cached pages and instant CMS edits, Postgres, a secure admin panel, an AI assistant that answers from my real content, and automatic search-engine submission.",
  features: [
    "Cached public pages that update the moment I save",
    "Admin panel: posts, projects, inbox, newsletter, media, backups",
    "Encrypted settings, signed sessions, rate-limited login",
    "AI assistant grounded in the site's own content",
    "Structured data, llms.txt and automatic IndexNow / Bing / Google pings",
  ],
  stack: ["Next.js 16", "React 19", "TypeScript", "Tailwind CSS", "PostgreSQL (Neon)", "Drizzle ORM", "Cloudinary", "Gemini API", "Netlify"],
  liveUrl: "https://sakebul.com",
  accent: "#d4ff3f",
  /** The site's own social preview card, copied into Cloudinary. */
  image: "https://sakebul.com/opengraph-image",
};

async function main() {
  const { db, schema } = await import("../src/db");
  const { eq } = await import("drizzle-orm");
  const { uploadRemote } = await import("../src/lib/cloudinary");
  if (!db) throw new Error("DATABASE_URL is not set");

  const drafts = readdirSync(DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ slug: f.replace(/\.md$/, ""), content: readFileSync(`${DIR}/${f}`, "utf8").replace(/\r\n?/g, "\n").trim() }));
  const rows = await db
    .select({ id: schema.projects.id, slug: schema.projects.slug, caseStudy: schema.projects.caseStudy, visible: schema.projects.visible })
    .from(schema.projects);

  const hasPortfolio = rows.some((r) => r.slug === PORTFOLIO.slug);
  if (!hasPortfolio) {
    console.log(`${APPLY ? "add " : "new "} project ${PORTFOLIO.slug} (${PORTFOLIO.title})`);
    if (APPLY) {
      const imageUrl = await uploadRemote(PORTFOLIO.image, "projects", "portfolio-sakebul-com");
      const { slug, title, tag, role, description, features, stack, liveUrl, accent } = PORTFOLIO;
      // Added hidden: review it in Admin → Projects, then switch on "Show on site".
      await db.insert(schema.projects).values({ slug, title, tag, role, description, features, stack, liveUrl, accent, imageUrl, sortOrder: 3, visible: false, featured: false });
      rows.push({ id: "", slug, caseStudy: "", visible: false });
    }
  }

  for (const d of drafts) {
    const row = rows.find((r) => r.slug === d.slug);
    if (!row && !(d.slug === PORTFOLIO.slug && !APPLY)) {
      console.log(`skip ${d.slug}: no project with that slug`);
      continue;
    }
    if (row?.caseStudy.trim()) {
      console.log(`skip ${d.slug}: already has a case study`);
      continue;
    }
    const words = d.content.split(/\s+/).length;
    console.log(`${APPLY ? "save" : "new "} case study ${d.slug} (${words} words)${row && !row.visible ? " — project is hidden, so the page stays offline until you show it" : ""}`);
    if (APPLY) await db.update(schema.projects).set({ caseStudy: d.content, updatedAt: new Date() }).where(eq(schema.projects.slug, d.slug));
  }
  if (!APPLY) console.log("\nDry run — nothing changed. Run with --apply to write.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
