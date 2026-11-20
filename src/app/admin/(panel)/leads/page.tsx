import { connection } from "next/server";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import LeadsBoard from "@/components/admin/leads/LeadsBoard";
import { isStage, type Lead } from "@/components/admin/leads/shared";
import { isUuid } from "@/lib/ids";
import { getSetting } from "@/lib/settings";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="Leads" /><NoDb /></>);

  const { lead } = await searchParams;
  const m = schema.messages;
  const [rows, geminiKey] = await Promise.all([
    db
      .select({
        id: m.id,
        name: m.name,
        email: m.email,
        type: m.type,
        message: m.message,
        read: m.read,
        stage: m.stage,
        notes: m.notes,
        followUpAt: m.followUpAt,
        createdAt: m.createdAt,
      })
      .from(m)
      .orderBy(desc(m.createdAt))
      .limit(500),
    getSetting("ai.geminiKey"),
  ]);

  const leads: Lead[] = rows.map((r) => ({
    ...r,
    stage: isStage(r.stage) ? r.stage : "new",
    followUpAt: r.followUpAt ? r.followUpAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
  const openId = typeof lead === "string" && isUuid(lead) && leads.some((l) => l.id === lead) ? lead : null;

  return (
    <>
      <PageHead title="Leads" />
      <p className="-mt-4 mb-6 max-w-3xl text-sm text-dim">
        Every contact-form message is a lead. Drag cards between stages, keep notes, set a follow-up date (you get one email when it&apos;s
        due) and draft a reply with AI.
      </p>
      <LeadsBoard leads={leads} serverNow={new Date().getTime()} initialOpenId={openId} aiReady={Boolean(geminiKey)} />
    </>
  );
}
