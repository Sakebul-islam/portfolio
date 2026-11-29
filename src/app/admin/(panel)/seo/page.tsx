import { connection } from "next/server";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import SeoDoctor from "@/components/admin/seo/SeoDoctor";
import { summarize } from "@/lib/seo-audit";
import { getPostAudits } from "@/lib/seo-audit-cache";
import { getSetting } from "@/lib/settings";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function SeoPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="SEO Doctor" /><NoDb /></>);

  // Cached under the `posts` tag: the blog's Markdown is read once per cache window, not per visit.
  const [audits, geminiKey] = await Promise.all([getPostAudits(), getSetting("ai.geminiKey")]);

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
