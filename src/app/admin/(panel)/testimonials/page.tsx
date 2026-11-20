import { connection } from "next/server";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import TestimonialsPanel from "@/components/admin/testimonials/TestimonialsPanel";
import { getSeo } from "@/lib/seo";
import { getProfile } from "@/lib/settings";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function TestimonialsPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="Testimonials" /><NoDb /></>);

  const [rows, seo, profile] = await Promise.all([
    db.select().from(schema.testimonials).orderBy(desc(schema.testimonials.createdAt)).limit(500),
    getSeo(),
    getProfile(),
  ]);

  return (
    <>
      <PageHead title="Testimonials" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        Clients submit testimonials from a private page. Nothing appears on the homepage until you approve it; featured ones are shown first (up to 9 in
        total).
      </p>
      <TestimonialsPanel
        shareUrl={`${seo.siteUrl}/testimonial`}
        ownerName={profile.name.split(" ")[0] || profile.name}
        items={rows.map((r) => ({
          id: r.id,
          name: r.name,
          role: r.role,
          company: r.company,
          email: r.email,
          text: r.text,
          rating: r.rating,
          status: r.status,
          featured: r.featured,
          createdAt: r.createdAt.toISOString(),
          approvedAt: r.approvedAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
