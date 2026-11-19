import "server-only";
import { and, desc, eq, lt, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getProfile, getSetting } from "@/lib/settings";

/**
 * AI assistant insights (feature 9): what visitors ask the "Ask my AI" chat and what it couldn't answer.
 * Privacy: only the question, the reply, the model and the timing are stored — no IP, user agent or visitor id.
 */
export type ChatLogEntry = { question: string; reply: string; answered: boolean; model: string; ms: number };

/** Owner's time zone, used for "per day" buckets (same as the rest of the admin). */
export const INSIGHTS_TZ = "Asia/Dhaka";
const TZ = sql.raw(`'${INSIGHTS_TZ}'`);
const KEEP_DAYS = 90;
export const INSIGHT_RANGES = [7, 30, 90] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

/* ───────── answered heuristic ───────── */

const DEFLECTIONS = [
  "i don't have",
  "i do not have",
  "not sure",
  "don't know",
  "no information",
  "i can't share",
  "happy to discuss",
  "feel free to email",
  "reach out",
];

/** False when the reply is empty or reads like a deflection ("I don't have that — feel free to email …"). */
export function looksAnswered(reply: string, ownerEmail = ""): boolean {
  const r = reply.toLowerCase().replace(/[‘’ʼ]/g, "'"); // curly apostrophes → '
  if (!r.trim()) return false;
  if (DEFLECTIONS.some((p) => r.includes(p))) return false;
  const email = ownerEmail.trim().toLowerCase();
  return !(email && r.includes(email));
}

/** Same, with the owner's public email looked up. */
export async function replyAnswered(reply: string): Promise<boolean> {
  let email = "";
  try {
    email = (await getProfile()).email;
  } catch {
    email = await getSetting("profile.email").catch(() => "");
  }
  return looksAnswered(reply, email);
}

/* ───────── writing ───────── */

/** Stores one Q&A. Never throws — logging must not break the chat. */
export async function logChat(entry: ChatLogEntry): Promise<void> {
  if (!db) return;
  const question = entry.question.replace(/\s+/g, " ").trim().slice(0, 400);
  if (question.length < 2) return;
  try {
    await db.insert(schema.chatLogs).values({
      question,
      reply: entry.reply.trim().slice(0, 1200),
      answered: entry.answered,
      model: entry.model.slice(0, 40),
      ms: Math.min(2_147_483_647, Math.max(0, Math.round(entry.ms) || 0)),
    });
  } catch (err) {
    console.warn("[ai-insights] could not log chat", (err as Error).message);
  }
}

/** Daily cleanup: chat logs are kept for 90 days. */
export async function pruneChatLogs(): Promise<string> {
  if (!db) return "ai-insights: no database";
  const res = await db.delete(schema.chatLogs).where(lt(schema.chatLogs.createdAt, new Date(Date.now() - KEEP_DAYS * 86_400_000)));
  return `ai-insights: removed ${res.rowCount ?? 0} chat log(s) older than ${KEEP_DAYS} days`;
}

/** The reminder line added to Admin → AI knowledge (lines starting with TODO are hidden from the AI). */
export function todoLine(question: string) {
  return `TODO: Answer visitors' question — "${question.replace(/\s+/g, " ").trim()}"`;
}

/* ───────── reading (admin page) ───────── */

export type ChatRow = { id: string; question: string; reply: string; answered: boolean; model: string; ms: number; createdAt: Date };
export type TopQuestion = { question: string; count: number; unanswered: number; lastAsked: Date };
export type DayBucket = { day: string; total: number; unanswered: number };

const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: INSIGHTS_TZ }).format(d); // YYYY-MM-DD

/** Everything the AI insights page shows, for the last `days` calendar days (owner's time zone, today included). */
export async function getInsights(days: InsightRange) {
  if (!db) return null;
  const c = schema.chatLogs;
  // Start of the first day in the range, in the owner's time zone.
  const since = sql`((date_trunc('day', now() at time zone ${TZ}) - make_interval(days => ${days - 1})) at time zone ${TZ})`;
  const inRange = sql`${c.createdAt} >= ${since}`;
  const day = sql<string>`to_char(${c.createdAt} at time zone ${TZ}, 'YYYY-MM-DD')`;
  // Group "What's your stack?" and "what's your stack" together.
  const norm = sql<string>`btrim(regexp_replace(regexp_replace(lower(${c.question}), '[[:punct:]’‘“”…？！¿¡।]+', '', 'g'), '\\s+', ' ', 'g'))`;
  const cols = { id: c.id, question: c.question, reply: c.reply, answered: c.answered, model: c.model, ms: c.ms, createdAt: c.createdAt };

  const [[kpi], models, daily, top, unanswered, recent] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)::int`,
        answered: sql<number>`(count(*) filter (where ${c.answered}))::int`,
        avgMs: sql<number | null>`round(avg(${c.ms}) filter (where ${c.reply} <> ''))::int`,
      })
      .from(c)
      .where(inRange),
    db
      .select({ model: c.model, n: sql<number>`count(*)::int` })
      .from(c)
      .where(and(inRange, ne(c.model, "")))
      .groupBy(c.model)
      .orderBy(desc(sql`count(*)`))
      .limit(3),
    db
      .select({ day, total: sql<number>`count(*)::int`, unanswered: sql<number>`(count(*) filter (where not ${c.answered}))::int` })
      .from(c)
      .where(inRange)
      .groupBy(day),
    db
      .select({
        key: norm,
        question: sql<string>`(array_agg(${c.question} order by ${c.createdAt} desc))[1]`,
        count: sql<number>`count(*)::int`,
        unanswered: sql<number>`(count(*) filter (where not ${c.answered}))::int`,
        lastAsked: sql<Date>`max(${c.createdAt})`.mapWith(c.createdAt),
      })
      .from(c)
      .where(inRange)
      .groupBy(norm)
      .having(sql`${norm} <> ''`)
      .orderBy(desc(sql`count(*)`), desc(sql`max(${c.createdAt})`))
      .limit(10),
    db.select(cols).from(c).where(and(inRange, eq(c.answered, false))).orderBy(desc(c.createdAt)).limit(50),
    db.select(cols).from(c).where(inRange).orderBy(desc(c.createdAt)).limit(50),
  ]);

  // One bucket per calendar day, including days with no questions.
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const buckets: DayBucket[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(new Date(Date.now() - i * 86_400_000));
    buckets.push({ day: key, total: byDay.get(key)?.total ?? 0, unanswered: byDay.get(key)?.unanswered ?? 0 });
  }

  const total = kpi?.total ?? 0;
  const modelTotal = models.reduce((s, m) => s + m.n, 0);
  return {
    /** Server time of this snapshot (for "x min ago"). */
    now: Date.now(),
    total,
    answered: kpi?.answered ?? 0,
    answeredPct: total ? Math.round(((kpi?.answered ?? 0) / total) * 100) : null,
    avgMs: kpi?.avgMs ?? null,
    topModel: models[0] ? { model: models[0].model, share: Math.round((models[0].n / modelTotal) * 100) } : null,
    daily: buckets,
    top: top.map((t): TopQuestion => ({ question: t.question, count: t.count, unanswered: t.unanswered, lastAsked: t.lastAsked })),
    unanswered: unanswered as ChatRow[],
    recent: recent as ChatRow[],
  };
}
