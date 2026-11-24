/**
 * Copies the portfolio's current static content (src/lib/data.ts) into Neon,
 * plus a welcome blog post. Safe to re-run: existing slugs/companies are skipped.
 *
 *   npm run db:seed
 */
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

async function main() {
  const { db, schema } = await import("../src/db");
  const { jobs, projects } = await import("../src/lib/data");
  if (!db) throw new Error("DATABASE_URL is not set — add it to .env.local first.");

  const existingProjects = new Set((await db.select({ slug: schema.projects.slug }).from(schema.projects)).map((r) => r.slug));
  let p = 0;
  for (const [i, x] of projects.entries()) {
    if (existingProjects.has(x.slug)) continue;
    await db.insert(schema.projects).values({
      slug: x.slug,
      title: x.title,
      tag: x.tag,
      role: x.role,
      description: x.desc,
      features: x.features,
      stack: x.stack,
      imageUrl: `/work/${x.slug}.png`,
      liveUrl: x.live,
      clientUrl: x.client,
      serverUrl: x.server,
      accent: x.accent,
      sortOrder: i,
    });
    p++;
  }

  const existingJobs = new Set((await db.select({ company: schema.jobs.company }).from(schema.jobs)).map((r) => r.company));
  let j = 0;
  for (const [i, x] of jobs.entries()) {
    if (existingJobs.has(x.company)) continue;
    await db.insert(schema.jobs).values({
      title: x.title,
      company: x.company,
      monogram: x.monogram,
      type: x.type,
      mode: x.mode,
      location: x.location,
      start: x.start,
      end: x.end,
      summary: x.summary,
      highlights: x.highlights,
      stack: x.stack,
      sortOrder: i,
    });
    j++;
  }

  const welcome = await db.select({ id: schema.posts.id }).from(schema.posts).limit(1);
  let b = 0;
  if (welcome.length === 0) {
    await db.insert(schema.posts).values({
      slug: "hello-world",
      title: "Hello, world — welcome to my blog",
      excerpt: "Why I'm starting to write in public, and what you can expect here: frontend craft, Next.js, and my journey into AI-driven engineering.",
      tags: ["Personal", "Next.js"],
      published: true,
      publishedAt: new Date(),
      content: `I've been building for the web for a while now — first with the MERN stack, and today as a **Mid-level Frontend Developer at Unlocklive IT Limited**, where I build React & Next.js interfaces and premium ThemeForest templates.

## Why a blog?

Writing forces clarity. Every time I explain something, I understand it better. So this is where I'll share:

- **Frontend craft** — animation, layout and the small details users feel
- **Next.js** — patterns I use in production
- **My AI-driven engineering journey** — TypeScript, PostgreSQL, Docker and LLM apps

> This post is a placeholder written during setup — edit or delete it from the admin panel.

Thanks for reading. If you want to talk, the contact form goes straight to my inbox.`,
    });
    b++;
  }

  console.log(`✓ Seeded ${p} project(s), ${j} job(s), ${b} post(s).`);
}

main().catch((err) => {
  console.error("✗", err.message);
  process.exit(1);
});
