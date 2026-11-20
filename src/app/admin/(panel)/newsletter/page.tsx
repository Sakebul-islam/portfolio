import { connection } from "next/server";
import { and, count, desc, eq, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import NewsletterPanel, { type NlPost } from "@/components/admin/newsletter/NewsletterPanel";
import SubscriberTable from "@/components/admin/newsletter/SubscriberTable";
import { canSendMail, mailConfig } from "@/lib/mailer";
import { autoWindowStart, getNewsletterConfig, getNewsletterHistory, getNewsletterProgress } from "@/lib/features/newsletter";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function NewsletterPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="Newsletter" /><NoDb /></>);

  const now = new Date();
  const [cfg, progress, history, mailReady, mail, statusCounts, subscribers, posts] = await Promise.all([
    getNewsletterConfig(),
    getNewsletterProgress(),
    getNewsletterHistory(),
    canSendMail(),
    mailConfig(),
    db.select({ status: schema.subscribers.status, n: count() }).from(schema.subscribers).groupBy(schema.subscribers.status),
    db
      .select({
        id: schema.subscribers.id,
        email: schema.subscribers.email,
        status: schema.subscribers.status,
        source: schema.subscribers.source,
        createdAt: schema.subscribers.createdAt,
        confirmedAt: schema.subscribers.confirmedAt,
      })
      .from(schema.subscribers)
      .orderBy(desc(schema.subscribers.createdAt))
      .limit(5000),
    db
      .select({ id: schema.posts.id, slug: schema.posts.slug, title: schema.posts.title, publishedAt: schema.posts.publishedAt, newsletterSentAt: schema.posts.newsletterSentAt })
      .from(schema.posts)
      .where(and(eq(schema.posts.published, true), lte(schema.posts.publishedAt, now)))
      .orderBy(desc(schema.posts.publishedAt))
      .limit(300),
  ]);

  const counts = { active: 0, pending: 0, unsubscribed: 0 };
  for (const r of statusCounts) if (r.status in counts) counts[r.status as keyof typeof counts] = Number(r.n);

  const view = (p: (typeof posts)[number]): NlPost => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    publishedAt: (p.publishedAt ?? now).toISOString(),
    sentAt: p.newsletterSentAt?.toISOString() ?? null,
  });
  const byId = new Map(posts.map((p) => [p.id, p]));
  const from = autoWindowStart(cfg, now);
  const queued = new Set(cfg.queue);
  const sendingId = progress?.postId ?? null;

  // Upcoming automatic sends: fresh posts since auto-send was switched on, not emailed yet (oldest goes first).
  const upcoming = cfg.autoSend
    ? posts
        .filter((p) => p.publishedAt && p.publishedAt >= from && !p.newsletterSentAt && p.id !== sendingId && !queued.has(p.id))
        .reverse()
        .map(view)
    : [];

  // History: the log (with counts) plus any post marked as sent that isn't in the log.
  const logged = new Set(history.map((h) => h.postId));
  const past = [
    ...history.map((h) => ({ ...h, title: byId.get(h.postId)?.title ?? h.title })),
    ...posts
      .filter((p) => p.newsletterSentAt && !logged.has(p.id))
      .map((p) => ({ postId: p.id, slug: p.slug, title: p.title, sent: -1, failed: 0, at: p.newsletterSentAt!.toISOString() })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 30);

  const sendingPost = sendingId ? byId.get(sendingId) : undefined;

  return (
    <>
      <PageHead title="Newsletter" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        Readers subscribe from the blog and are active right away (no confirmation email). Each new post is emailed to active subscribers in small batches — one email per post, with a
        one-click unsubscribe link.
      </p>
      <NewsletterPanel
        counts={counts}
        autoSend={cfg.autoSend}
        enabledAt={cfg.enabledAt}
        mailReady={mailReady}
        owner={mail.owner}
        sending={
          progress && sendingPost
            ? { post: view(sendingPost), sent: progress.sent, failed: progress.failed, startedAt: progress.startedAt, manual: progress.manual }
            : null
        }
        queue={cfg.queue.map((id) => byId.get(id)).filter((p) => p !== undefined).map(view)}
        upcoming={upcoming}
        history={past}
        posts={posts.filter((p) => p.id !== sendingId).map(view)}
      />
      <SubscriberTable
        subscribers={subscribers.map((s) => ({
          id: s.id,
          email: s.email,
          status: s.status,
          source: s.source,
          createdAt: s.createdAt.toISOString(),
          confirmedAt: s.confirmedAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
