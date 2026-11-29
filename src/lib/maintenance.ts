import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings, clearSettingsMemo } from "./settings";
import { pruneAnalytics } from "./features/analytics";
import { sendFollowUpReminders } from "./features/leads";
import { releaseScheduledPosts } from "./features/scheduling";
import { sendNewsletterBatch } from "./features/newsletter";
import { pruneMonitor, recordUptime, type Ping } from "./features/monitor";
import { scheduledBackupIfDue } from "./features/backups";
import { pruneChatLogs } from "./features/ai-insights";
import { pruneAutoblogRuns } from "./autoblog/pipeline";
import { dailySearchRefresh, pingNewPosts } from "./indexnow";
import { linkedinExpiryReminder } from "./linkedin";
import { dbUsageAlert } from "./features/db-usage";

const LAST_RUN_KEY = "maintenance.lastRun";
const LAST_PRUNE_KEY = "maintenance.lastPrune";
const LOCK_KEY = "maintenance.lock";

async function put(key: string, value: string) {
  if (!db) return;
  await db
    .insert(schema.settings)
    .values({ key, value, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  clearSettingsMemo();
}

/**
 * Background jobs, run by the scheduler every ~5 minutes (Netlify scheduled function in production,
 * the dev clock locally). Every task is independent: one failing never stops the others.
 */
export async function runMaintenance({ pings = [] }: { pings?: Ping[] } = {}) {
  const report: string[] = [];
  const run = async (name: string, fn: () => Promise<string>) => {
    try {
      report.push(await fn());
    } catch (err) {
      console.error(`[maintenance] ${name} failed`, err);
      report.push(`${name}: failed — ${(err as Error).message}`);
    }
  };

  const now = new Date();

  // Single-flight: the live scheduler and a local dev clock share the database —
  // only one maintenance run at a time (lock expires after 4 minutes in case a run dies).
  if (db) {
    const until = new Date(now.getTime() + 4 * 60_000).toISOString();
    const [got] = await db
      .insert(schema.settings)
      .values({ key: LOCK_KEY, value: until, encrypted: false, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.settings.key,
        set: { value: until, updatedAt: now },
        setWhere: sql`${schema.settings.value} < ${now.toISOString()}`,
      })
      .returning({ key: schema.settings.key });
    if (!got) return ["maintenance: another run is in progress — skipped"];
  }

  try {
    return await runTasks(now, pings, run, report);
  } finally {
    if (db) await db.update(schema.settings).set({ value: new Date(0).toISOString() }).where(eq(schema.settings.key, LOCK_KEY));
  }
}

async function runTasks(now: Date, pings: Ping[], run: (name: string, fn: () => Promise<string>) => Promise<void>, report: string[]) {
  // One query for both timestamps (not one settings read per key).
  const marks = await getSettings([LAST_RUN_KEY, LAST_PRUNE_KEY]);
  const lastRun = new Date(marks[LAST_RUN_KEY] || now.getTime() - 10 * 60_000);
  await put(LAST_RUN_KEY, now.toISOString());

  if (pings.length) await run("monitor", () => recordUptime(pings));
  await run("scheduling", () => releaseScheduledPosts(lastRun));
  await run("indexnow", () => pingNewPosts(lastRun)); // new posts → Bing / ChatGPT search / Copilot right away
  await run("newsletter", sendNewsletterBatch);
  await run("leads", sendFollowUpReminders);
  await run("backups", scheduledBackupIfDue);
  await run("linkedin", () => linkedinExpiryReminder(now)); // email a day before the 60-day LinkedIn connection runs out

  // Once a day: drop old analytics / logs / pings.
  const lastPrune = Date.parse(marks[LAST_PRUNE_KEY] || "0");
  if (now.getTime() - lastPrune > 24 * 3_600_000) {
    const sinceLastDaily = new Date(lastPrune || now.getTime() - 26 * 3_600_000);
    await put(LAST_PRUNE_KEY, now.toISOString());
    await run("analytics", pruneAnalytics);
    await run("ai-insights", pruneChatLogs);
    await run("monitor-prune", pruneMonitor);
    await run("autoblog-prune", pruneAutoblogRuns); // keep autoblog_runs (and its big research JSON) bounded
    await run("db-usage", () => dbUsageAlert(now)); // email once a month past 80% of the database's transfer allowance
    // Every search engine, every day: changed pages re-sent, Google sitemap re-read, Bing catch-up.
    await run("search-refresh", () => dailySearchRefresh(sinceLastDaily));
  }
  return report;
}
