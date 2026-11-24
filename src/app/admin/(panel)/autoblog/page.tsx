import { connection } from "next/server";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import AutoblogPanel from "@/components/admin/AutoblogPanel";
import { TIMEZONES, getAiImageStatus, getConfig, getCovers, getHeartbeat } from "@/lib/autoblog/config";
import { countRuns, recentRuns, todayStatus, upcomingRun } from "@/lib/autoblog/pipeline";
import { getSetting } from "@/lib/settings";
import { linkedinStatus } from "@/lib/linkedin";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

/** Run history: the newest runs on page 1, older ones on the next pages (?runs=2, ?runs=3 …). */
const RUNS_PER_PAGE = 5;

export default async function AutoblogPage({ searchParams }: { searchParams: Promise<{ runs?: string | string[] }> }) {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="Auto-blog" /><NoDb /></>);

  const totalRuns = await countRuns();
  const pages = Math.max(1, Math.ceil(totalRuns / RUNS_PER_PAGE));
  const asked = Number([(await searchParams).runs].flat()[0]);
  const runPage = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, pages) : 1;

  const cfg = await getConfig();
  const [today, covers, heartbeat, runs, geminiKey, gmail, cloud, aiImage, linkedin] = await Promise.all([
    todayStatus(cfg),
    getCovers(),
    getHeartbeat(),
    recentRuns(RUNS_PER_PAGE, (runPage - 1) * RUNS_PER_PAGE),
    getSetting("ai.geminiKey"),
    getSetting("email.gmailUser"),
    getSetting("media.cloudName"),
    getAiImageStatus(),
    linkedinStatus(),
  ]);
  const postIds = runs.map((r) => r.postId).filter(Boolean) as string[];
  const posts = postIds.length
    ? await db.select({ id: schema.posts.id, title: schema.posts.title, slug: schema.posts.slug, published: schema.posts.published }).from(schema.posts).where(inArray(schema.posts.id, postIds))
    : [];
  const next = await upcomingRun(cfg);

  return (
    <>
      <PageHead title="Auto-blog" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        Every posting day the site reads your news sources, lets Gemini pick the strongest fresh story, writes an SEO post from the original
        articles (with sources), adds a real cover photo and publishes it — on the schedule you set here.
      </p>
      <AutoblogPanel
        config={cfg}
        covers={covers}
        aiImage={aiImage}
        linkedin={linkedin}
        timezones={TIMEZONES}
        heartbeat={heartbeat}
        today={today}
        next={
          next
            ? {
                research: next.research.toISOString(),
                publish: next.publish.toISOString(),
                inProgress: next.inProgress,
                startsNow: next.startsNow,
                retry: next.retry,
              }
            : null
        }
        checks={{ gemini: Boolean(geminiKey), gmail: Boolean(gmail), cloudinary: Boolean(cloud) }}
        runs={runs.map((r) => ({
          id: r.id,
          trigger: r.trigger,
          stage: r.stage,
          topic: r.topic,
          error: r.error,
          log: r.log,
          postId: r.postId,
          createdAt: r.createdAt.toISOString(),
          publishAt: r.publishAt.toISOString(),
        }))}
        posts={Object.fromEntries(posts.map((p) => [p.id, p]))}
        runPage={{ page: runPage, pages, total: totalRuns, perPage: RUNS_PER_PAGE }}
      />
    </>
  );
}
