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
      <PageHead title="SEO Doctor" intro="Each post scored out of 100. Open one to see what to fix." />
      <SeoDoctor audits={audits} summary={summarize(audits)} hasAi={Boolean(geminiKey)} />
    </>
  );
}
