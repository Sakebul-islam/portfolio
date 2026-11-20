import { connection } from "next/server";
import Link from "next/link";
import { BotMessageSquare, CircleHelp, Gauge, MessagesSquare, Sparkles, TrendingUp } from "lucide-react";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import DailyChart from "@/components/admin/ai-insights/DailyChart";
import UnansweredList from "@/components/admin/ai-insights/UnansweredList";
import RecentConversations from "@/components/admin/ai-insights/RecentConversations";
import { INSIGHT_RANGES, INSIGHTS_TZ, getInsights, todoLine, type InsightRange } from "@/lib/features/ai-insights";
import { getSetting } from "@/lib/settings";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

const card = "rounded-2xl border border-line bg-ink-2 p-5 sm:p-6";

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

  const kpis = [
    { label: "Questions", value: data.total.toLocaleString(), sub: `last ${days} days`, icon: MessagesSquare },
    {
      label: "Answered",
      value: data.answeredPct === null ? "—" : `${data.answeredPct}%`,
      sub: data.total ? `${data.total - data.answered} couldn't answer` : "no questions yet",
      icon: TrendingUp,
    },
    { label: "Avg response", value: data.avgMs ? secs(data.avgMs) : "—", sub: "question → full answer", icon: Gauge },
    { label: "Top model", value: data.topModel?.model.replace(/^gemini-/, "") ?? "—", sub: data.topModel ? `${data.topModel.share}% of answers` : "—", icon: Sparkles },
  ];

  return (
    <>
      <PageHead title="AI insights">
        <nav aria-label="Time range" className="flex gap-1 rounded-full border border-line p-1 text-sm">
          {INSIGHT_RANGES.map((r) => (
            <Link
              key={r}
              href={`/admin/ai-insights?range=${r}`}
              aria-current={r === days ? "page" : undefined}
              className={`rounded-full px-3.5 py-1 transition ${r === days ? "bg-volt text-ink" : "text-dim hover:text-paper"}`}
            >
              {r} days
            </Link>
          ))}
        </nav>
      </PageHead>
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        What visitors ask the “Ask my AI” assistant, and what it couldn&apos;t answer — add those to your{" "}
        <Link href="/admin/knowledge" className="text-paper underline decoration-line underline-offset-4 hover:decoration-volt">
          AI knowledge
        </Link>{" "}
        so it can next time. Only the question and reply are kept (90 days) — no names, IP addresses or browsers.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, sub, icon: Icon }) => (
          <div key={label} className="rounded-xl border border-line bg-ink-2 p-5">
            <div className="flex items-center justify-between text-dim">
              <span className="text-sm">{label}</span>
              <Icon className="size-4" />
            </div>
            <p className="mt-4 truncate text-3xl font-medium tracking-tight">{value}</p>
            <p className="mt-1 text-xs text-dim">{sub}</p>
          </div>
        ))}
      </div>

      {data.total === 0 ? (
        <section className={`${card} mt-6 flex flex-col items-center px-6 py-14 text-center`}>
          <BotMessageSquare className="size-8 text-volt" />
          <p className="mt-4 text-lg font-medium">No questions in the last {days} days</p>
          <p className="mt-2 max-w-md text-sm text-dim">
            When visitors use “Ask my AI” on your site, their questions appear here — with the ones the assistant couldn&apos;t answer, so you
            can teach it.
          </p>
        </section>
      ) : (
        <div className="mt-6 space-y-6 pb-16">
          <section className={card}>
            <h2 className="mb-4 text-base font-medium">Questions per day</h2>
            <DailyChart
              days={data.daily.map((d) => ({
                ...d,
                label: new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
              }))}
            />
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <section className={card}>
              <h2 className="text-base font-medium">Top questions</h2>
              <p className="mt-1 mb-3 text-xs text-dim">Similar wording grouped together (case and punctuation ignored).</p>
              <ol className="divide-y divide-line">
                {data.top.map((t, i) => (
                  <li key={i} className="flex items-start gap-3 py-2.5">
                    <span className="mt-0.5 w-5 shrink-0 text-right font-mono text-xs text-dim">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm break-words">{t.question}</p>
                      <p className="mt-0.5 text-xs text-dim" title={fmtWhen(t.lastAsked)}>
                        last asked {ago(t.lastAsked, now)}
                        {t.unanswered > 0 && <span className="text-iris"> · {t.unanswered}× couldn&apos;t answer</span>}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-ink-3 px-2 py-0.5 font-mono text-xs">{t.count}×</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className={card}>
              <h2 className="flex items-center gap-2 text-base font-medium">
                <CircleHelp className="size-4 text-iris" /> Couldn&apos;t answer
                {data.unanswered.length > 0 && <span className="rounded-full bg-iris/15 px-2 py-0.5 font-mono text-xs text-iris">{data.unanswered.length}</span>}
              </h2>
              <p className="mt-1 mb-3 text-xs text-dim">
                The assistant had no information, pointed to your email, or the AI was unavailable. “Add to AI knowledge” adds a TODO line — replace it
                with the answer.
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
            <h2 className="text-base font-medium">Recent conversations</h2>
            <p className="mt-1 mb-3 text-xs text-dim">The latest {data.recent.length} questions in this period — click a reply to read it in full.</p>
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
