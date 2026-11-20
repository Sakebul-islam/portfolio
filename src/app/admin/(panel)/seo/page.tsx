import { connection } from "next/server";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import SeoDoctor from "@/components/admin/seo/SeoDoctor";
import { auditPosts, summarize } from "@/lib/seo-audit";
import { getSetting } from "@/lib/settings";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function SeoPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="SEO Doctor" /><NoDb /></>);

  const [rows, siteUrl, geminiKey] = await Promise.all([
    db
      .select({
        id: schema.posts.id,
        slug: schema.posts.slug,
        title: schema.posts.title,
        excerpt: schema.posts.excerpt,
        content: schema.posts.content,
        coverUrl: schema.posts.coverUrl,
        tags: schema.posts.tags,
        published: schema.posts.published,
        publishedAt: schema.posts.publishedAt,
      })
      .from(schema.posts),
    getSetting("seo.siteUrl"),
    getSetting("ai.geminiKey"),
  ]);
  const audits = auditPosts(rows, { siteUrl });

  return (
    <>
      <PageHead title="SEO Doctor" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        A check-up for every post — published, scheduled and drafts. Each post gets a score out of 100 with what to fix; open a post to fix its
        title and description with AI, add related links, or check its outbound links.
      </p>
      <SeoDoctor audits={audits} summary={summarize(audits)} hasAi={Boolean(geminiKey)} />
    </>
  );
}
