import { connection } from "next/server";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import CalendarBoard from "@/components/admin/calendar/CalendarBoard";
import { loadCalendar } from "@/lib/features/scheduling";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="Calendar" /><NoDb /></>);
  const { m } = await searchParams;
  const data = await loadCalendar(Array.isArray(m) ? m[0] : m);
  if (!data) return (<><PageHead title="Calendar" /><NoDb /></>);

  return (
    <>
      <PageHead title="Calendar" intro="Drag a draft onto a day to schedule it, or a scheduled post to move it." newHref="/admin/posts/new" newLabel="New post" />
      <CalendarBoard key={data.month} data={data} />
    </>
  );
}
