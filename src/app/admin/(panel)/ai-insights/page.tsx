import { connection } from "next/server";
import Link from "next/link";
import { Figure, Figures } from "@/components/admin/Figures";
import { db } from "@/db";
import { NoDb, PageHead, Segments } from "@/components/admin/PageHead";
import DailyChart from "@/components/admin/ai-insights/DailyChart";
import UnansweredList from "@/components/admin/ai-insights/UnansweredList";
import RecentConversations from "@/components/admin/ai-insights/RecentConversations";
import { INSIGHT_RANGES, INSIGHTS_TZ, getInsights, todoLine, type InsightRange } from "@/lib/features/ai-insights";
import { getSetting } from "@/lib/settings";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

const card = "rounded-xl border border-line bg-ink-2 p-5 sm:p-6";

const fmtWhen = (d: Date) => d.toLocaleString("en-US", { timeZone: INSIGHTS_TZ, dateStyle: "medium", timeStyle: "short" });
function ago(d: Date, now: number) {
  const m = Math.round((now - d.getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  const days = Math.round(m / 1440);
  return days < 14 ? `${days} d ago` : d.toLocaleDateString("en-GB", { timeZone: INSIGHTS_TZ, day: "numeric", month: "short" });
}
const secs = (ms: number) => (ms ? `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s` : "");

export default async function AiInsightsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="AI insights" /><NoDb /></>);

  const { range } = await searchParams;
  const days: InsightRange = INSIGHT_RANGES.find((r) => String(r) === range) ?? 30;
  const [data, knowledge] = await Promise.all([getInsights(days), getSetting("ai.knowledge")]);
  if (!data) return (<><PageHead title="AI insights" /><NoDb /></>);
  const { now } = data;
  const todos = new Set(knowledge.split("\n").map((l) => l.trim()));

  return (
    <>
      <PageHead
        title="AI insights"
        intro={
          <>
            What visitors ask the “Ask my AI” chat. Teach it what it missed in{" "}
            <Link href="/admin/knowledge" className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper">
              AI knowledge
            </Link>
            . Kept for 90 days without names or IP addresses.
          </>
        }
      >
        <Segments label="Time range" items={INSIGHT_RANGES.map((r) => ({ href: `/admin/ai-insights?range=${r}`, label: `${r} days`, on: r === days }))} />
      </PageHead>

      {data.total === 0 ? (
        <section className={card}>
          <p className="text-sm font-medium">No questions in the last {days} days</p>
          <p className="mt-1 text-sm text-dim">When someone uses the chat on your site, their question and its reply show up here.</p>
        </section>
      ) : (
        <div className="space-y-6">
          <Figures>
            <Figure label="Questions" value={data.total.toLocaleString("en-US")}>
              in {days} days
            </Figure>
            <Figure label="Answered" value={data.answeredPct === null ? "–" : `${data.answeredPct}%`}>
              {data.total - data.answered} missed
            </Figure>
            <Figure label="Average reply time" value={data.avgMs ? secs(data.avgMs) : "–"} />
            <Figure label="Model used most" value={data.topModel?.model.replace(/^gemini-/, "") ?? "–"}>
              {data.topModel && `${data.topModel.share}% of answers`}
            </Figure>
          </Figures>
          <section className={card}>
            <h2 className="mb-4 text-sm font-medium">Questions per day</h2>
            <DailyChart
              days={data.daily.map((d) => ({
                ...d,
                label: new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
              }))}
            />
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className={card}>
              <h2 className="mb-2 text-sm font-medium">Asked most</h2>
                            <ol className="divide-y divide-line">
                {data.top.map((t, i) => (
                  <li key={i} className="flex items-start gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm break-words">{t.question}</p>
                      <p className="mt-0.5 text-xs text-dim" title={fmtWhen(t.lastAsked)}>
                        last asked {ago(t.lastAsked, now)}
                        {t.unanswered > 0 && <>, missed {t.unanswered === 1 ? "once" : `${t.unanswered} times`}</>}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm text-dim tabular-nums">{t.count}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className={card}>
              <h2 className="text-sm font-medium">Couldn&apos;t answer</h2>
              <p className="mt-1 mb-3 text-xs text-dim">
                Add a question to AI knowledge, then write the answer there.
              </p>
              <UnansweredList
                items={data.unanswered.map((r) => ({
                  id: r.id,
                  question: r.question,
                  reply: r.reply,
                  when: fmtWhen(r.createdAt),
                  ago: ago(r.createdAt, now),
                  inKnowledge: todos.has(todoLine(r.question)),
                }))}
              />
            </section>
          </div>

          <section className={card}>
            <h2 className="text-sm font-medium">Recent conversations</h2>
            <p className="mt-1 mb-3 text-xs text-dim">Click a reply to read all of it.</p>
            <RecentConversations
              items={data.recent.map((r) => ({
                id: r.id,
                question: r.question,
                reply: r.reply,
                answered: r.answered,
                model: r.model,
                seconds: secs(r.ms),
                when: fmtWhen(r.createdAt),
                ago: ago(r.createdAt, now),
              }))}
            />
          </section>
        </div>
      )}
    </>
  );
}
