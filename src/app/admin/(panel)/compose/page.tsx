import { connection } from "next/server";
import { desc } from "drizzle-orm";
import { Send } from "lucide-react";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import ComposeForm from "@/components/admin/ComposeForm";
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
    db.select().from(schema.sentEmails).orderBy(desc(schema.sentEmails.sentAt)).limit(50),
    getProfile(),
  ]);

  return (
    <>
      <PageHead title="Send email" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        Email anyone — a client, a recruiter, a follow-up — from your own address. Pick <strong className="text-paper">From</strong>: your domain mailbox or
        Gmail (your last choice is remembered). The domain mailbox is set up in Settings → Email.
      </p>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <ComposeForm senders={senders} initial={{ to: one(q.to), subject: one(q.subject) }} signature={signatureFromProfile(profile)} />

        <section aria-labelledby="sent-title" className="rounded-xl border border-line bg-ink-2 p-5 xl:self-start">
          <h2 id="sent-title" className="mb-3 flex items-center gap-2 text-sm font-medium">
            <Send className="size-4 text-volt" /> Sent <span className="text-dim">({sent.length})</span>
          </h2>
          {sent.length === 0 ? (
            <p className="text-sm text-dim">Nothing sent from here yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {sent.map((e) => (
                <li key={e.id} className="py-2">
                  <details className="group">
                    <summary className="cursor-pointer list-none">
                      <span className="block truncate text-sm font-medium group-open:text-volt">{e.subject}</span>
                      <span className="block truncate text-xs text-dim">
                        To {e.to}
                        {e.cc && ` · Cc ${e.cc}`} · {when(e.sentAt)}
                      </span>
                    </summary>
                    <p className="mt-2 max-h-64 overflow-y-auto rounded-lg bg-ink p-3 text-xs leading-relaxed whitespace-pre-wrap break-words text-paper/85" data-lenis-prevent>
                      {e.body}
                    </p>
                    <p className="mt-1 text-[0.7rem] text-dim">From {e.fromAddress}</p>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
