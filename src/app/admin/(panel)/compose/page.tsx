import { connection } from "next/server";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import ComposeForm from "@/components/admin/ComposeForm";
import SentList from "@/components/admin/SentList";
import { requireAdmin } from "@/lib/auth";
import { mailSenders, signatureFromProfile } from "@/lib/mailer";
import { getProfile } from "@/lib/settings";

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 500) ?? "";

/** Admin → Send email: write to anyone from your own address, and see what you've sent. `?to=&subject=` pre-fill it. */
export default async function ComposePage({ searchParams }: PageProps<"/admin/compose">) {
  await requireAdmin(); // full session check — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Send email" /><NoDb /></>);
  const q = await searchParams;
  const [senders, sent, profile] = await Promise.all([
    mailSenders(),
    db.select().from(schema.sentEmails).orderBy(desc(schema.sentEmails.sentAt)).limit(500),
    getProfile(),
  ]);

  return (
    <>
      <PageHead title="Send email" intro="Send from your domain mailbox or Gmail." />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <ComposeForm senders={senders} initial={{ to: one(q.to), subject: one(q.subject) }} signature={signatureFromProfile(profile)} />

        <section aria-labelledby="sent-title" className="rounded-xl border border-line bg-ink-2 p-5 xl:self-start">
          <h2 id="sent-title" className="mb-3 text-base font-medium">
            Sent {sent.length > 0 && <span className="ml-1 text-sm font-normal text-dim tabular-nums">{sent.length}</span>}
          </h2>
          {sent.length === 0 ? (
            <p className="text-sm text-dim">Nothing sent from here yet.</p>
          ) : (
            <SentList
              items={sent.map((e) => ({ id: e.id, to: e.to, cc: e.cc ?? "", subject: e.subject, body: e.body, from: e.fromAddress, when: when(e.sentAt) }))}
            />
          )}
        </section>
      </div>
    </>
  );
}
