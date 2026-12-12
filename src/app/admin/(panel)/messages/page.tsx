import { connection } from "next/server";
import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { CheckCheck, Inbox } from "lucide-react";
import { db, schema } from "@/db";
import { shortDevice } from "@/lib/user-agent";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import InboxList from "@/components/admin/InboxList";
import { markAllRead } from "@/app/admin/inbox-actions";
import { mailSenders } from "@/lib/mailer";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function MessagesPage({ searchParams }: PageProps<"/admin/messages">) {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Inbox" /><NoDb /></>);
  const { filter } = await searchParams;
  const unreadOnly = filter === "unread";
  const rows = await db
    .select()
    .from(schema.messages)
    .where(unreadOnly ? eq(schema.messages.read, false) : undefined)
    .orderBy(desc(schema.messages.createdAt))
    .limit(1000);
  const unread = unreadOnly ? rows.length : rows.filter((r) => !r.read).length;
  // Replies sent from here, shown as a thread under each message; and who new replies come from.
  const [replies, senders] = await Promise.all([
    rows.length
      ? db
          .select()
          .from(schema.messageReplies)
          .where(inArray(schema.messageReplies.messageId, rows.map((r) => r.id)))
          .orderBy(asc(schema.messageReplies.sentAt))
      : Promise.resolve([]),
    mailSenders(),
  ]);

  return (
    <>
      <PageHead title="Inbox">
        {unread > 0 && (
          <form action={markAllRead}>
            <button className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm text-dim hover:text-paper">
              <CheckCheck className="size-4" /> Mark all read
            </button>
          </form>
        )}
      </PageHead>

      <div className="mb-4 flex gap-2 text-sm">
        {[
          ["All", "/admin/messages", !unreadOnly],
          [`Unread${unread ? ` (${unread})` : ""}`, "/admin/messages?filter=unread", unreadOnly],
        ].map(([label, href, active]) => (
          <Link
            key={String(href)}
            href={String(href)}
            aria-current={active ? "page" : undefined}
            className={`rounded-md border px-2.5 py-1.5 ${active ? "border-transparent bg-ink-3 text-paper" : "border-transparent text-dim hover:text-paper"}`}
          >
            {label}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-line p-14 text-center text-dim">
          <Inbox className="mb-3 size-8" />
          {unreadOnly ? "You're all caught up." : "No messages yet. They'll appear here when someone uses your contact form."}
        </div>
      ) : (
        <>
          <InboxList
            messages={rows.map((r) => ({
              id: r.id,
              name: r.name,
              email: r.email,
              type: r.type,
              message: r.message,
              ip: r.ip,
              device: shortDevice(r.userAgent),
              emailed: r.emailed,
              read: r.read,
              createdAt: r.createdAt.toISOString(),
              replies: replies
                .filter((x) => x.messageId === r.id)
                .map((x) => ({ id: x.id, body: x.body, fromAddress: x.fromAddress, sentAt: x.sentAt.toISOString() })),
            }))}
            senders={senders}
          />
          <p className="mt-4 text-xs text-dim">In an open message, the up and down keys move between messages and Esc closes it.</p>
        </>
      )}
    </>
  );
}
