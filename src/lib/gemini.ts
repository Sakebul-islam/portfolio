import "server-only";
import { GoogleGenAI, type ContentListUnion, type GenerateContentConfig } from "@google/genai";
import { getSetting } from "./settings";

/**
 * One place for every Gemini call (chat, AI writer, knowledge, settings test).
 *
 * Speed rules:
 *  - the fastest reliable model goes first (flash-lite answers in ~1 s);
 *  - a model that doesn't start answering within `firstTokenMs` is skipped;
 *  - a model that just failed (overloaded, out of quota, retired) is benched for a while,
 *    so the next request doesn't wait on it again.
 */
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
];

/** When every model is overloaded (503s come in waves), wait and go round the chain again. */
const RETRY_DELAYS_MS = [1_500, 4_000];
/** Don't start another round once this much time has gone by. */
const RETRY_BUDGET_MS = 30_000;
/**
 * Hard ceiling for one whole call, retries included. The site runs on Netlify, which kills a server
 * function at 60 s — and a killed request crashes the admin page instead of showing an error.
 */
const MAX_CALL_MS = 50_000;
/** Not worth starting another model with less time than this left. */
const MIN_ATTEMPT_MS = 6_000;

const benchedUntil = new Map<string, number>();

const statusOf = (err: unknown) => (err as { status?: number })?.status;
const isTimeout = (err: unknown) => ["AbortError", "TimeoutError"].includes((err as Error)?.name);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function benchFor(err: unknown) {
  const s = statusOf(err);
  if (s === 404) return 6 * 3600_000; // retired / not on this key
  if (s === 429) return 10 * 60_000; // quota for this model used up
  return 2 * 60_000; // overloaded, stalled or errored
}

/** Models that may answer, ready ones first. Benched models go last instead of being dropped, since an overload can clear in seconds. */
async function modelOrder() {
  const preferred = (await getSetting("ai.model")).trim();
  const all = [...new Set([preferred, ...CHAIN].filter(Boolean))];
  const now = Date.now();
  const until = (m: string) => benchedUntil.get(m) ?? 0;
  const ready = all.filter((m) => until(m) <= now);
  const benched = all.filter((m) => until(m) > now).sort((a, b) => until(a) - until(b));
  return [...ready, ...benched];
}

/** A failure that another try a few seconds later can fix (overloaded, stalled, dropped connection) — not a quota or a retired model. */
const worthAnotherRound = (err: unknown) => {
  const s = statusOf(err);
  return s !== 429 && s !== 404 && isTransientAiError(err);
};

export class AiError extends Error {}

/**
 * Errors that usually clear up by themselves — overloaded (5xx), rate-limited / out of quota (429),
 * timed out or a dropped connection. Worth retrying later instead of counting as a real failure.
 */
export function isTransientAiError(err: unknown) {
  const s = statusOf(err);
  if (s === 429 || (typeof s === "number" && s >= 500)) return true;
  if (isTimeout(err)) return true;
  return s === undefined && err instanceof TypeError && /fetch failed|network|socket|ECONN|ETIMEDOUT/i.test(err.message);
}

/** Friendly message for the admin UI. */
export function aiErrorMessage(err: unknown) {
  if (err instanceof AiError) return err.message;
  if (isTimeout(err)) return "Gemini took too long to respond — it's probably overloaded. Please try again in a minute.";
  const s = statusOf(err);
  if (s === 429) return "Gemini's free quota is used up for now — it resets daily (or enable billing in Google AI Studio).";
  if (s === 400 || s === 401 || s === 403) return "Gemini rejected the request — check the API key in Settings → AI.";
  if (typeof s === "number" && s >= 500)
    return "Google's Gemini servers are overloaded right now (every model was tried, a few times). This is on Google's side — please try again in a minute or two.";
  return "The AI is busy right now — please try again in a minute.";
}

type Opts = {
  apiKey: string;
  contents: ContentListUnion;
  config?: Omit<GenerateContentConfig, "abortSignal">;
  /** Give up on a model if no text has arrived by then. */
  firstTokenMs?: number;
  /** Hard cap for the whole call, retries included (never more than MAX_CALL_MS). */
  totalMs?: number;
  /** Absolute time (ms since epoch) by which everything must be done — set by generateGemini across its restarts. */
  deadline?: number;
};

const outOfTime = () =>
  new AiError("Gemini couldn't finish in time — it's overloaded right now. Please try again in a minute, or pick a shorter length.");

/** Streams the answer from the first model that actually starts responding. */
export async function streamGemini({ apiKey, contents, config, firstTokenMs = 8_000, totalMs = 90_000, deadline }: Opts) {
  const ai = new GoogleGenAI({ apiKey });
  const started = Date.now();
  const end = deadline ?? started + Math.min(totalMs, MAX_CALL_MS);
  let lastErr: unknown = outOfTime();
  const tried: string[] = [];

  for (let round = 0; ; round++) {
    let anyRetryable = false;
    for (const model of await modelOrder()) {
      const left = end - Date.now();
      if (left < MIN_ATTEMPT_MS) break; // no time for another model — report what we have
      const ctrl = new AbortController();
      const firstTimer = setTimeout(() => ctrl.abort(), Math.min(firstTokenMs, left));
      const totalTimer = setTimeout(() => ctrl.abort(), left);
      try {
        const stream = await ai.models.generateContentStream({ model, contents, config: { ...config, abortSignal: ctrl.signal } });
        const it = stream[Symbol.asyncIterator]();
        // Wait for real text, so a model that accepts the request but stalls is skipped fast.
        let head = "";
        while (!head) {
          const r = await it.next();
          if (r.done) break;
          head = r.value.text ?? "";
        }
        clearTimeout(firstTimer);
        if (!head) throw Object.assign(new Error("Empty response"), { status: 500 });
        benchedUntil.delete(model);
        if (tried.length) console.info(`[gemini] answered by ${model} (skipped ${tried.join(", ")})`);

        async function* chunks() {
          try {
            yield head;
            for (;;) {
              const r = await it.next();
              if (r.done) return;
              if (r.value.text) yield r.value.text;
            }
          } finally {
            clearTimeout(totalTimer);
          }
        }
        return { model, chunks: chunks() };
      } catch (err) {
        clearTimeout(firstTimer);
        clearTimeout(totalTimer);
        const s = statusOf(err);
        if (s === 400 || s === 401 || s === 403) throw err; // bad key / bad request: other models won't help
        // Report the overload rather than a quota/retired error from a backup model.
        if (worthAnotherRound(err) || !worthAnotherRound(lastErr)) lastErr = err;
        if (worthAnotherRound(err)) anyRetryable = true;
        benchedUntil.set(model, Date.now() + benchFor(err));
        tried.push(`${model} ${s ?? (isTimeout(err) ? "timeout" : "error")}`);
        console.warn(`[gemini] ${model} failed (${s ?? (err as Error).name}) — trying next model`);
      }
    }
    // Every model failed. Overloads come in waves, so wait a moment and go round once or twice more.
    const delay = RETRY_DELAYS_MS[round];
    if (!anyRetryable || delay === undefined || Date.now() - started + delay > RETRY_BUDGET_MS) break;
    if (Date.now() + delay + MIN_ATTEMPT_MS > end) break;
    console.warn(`[gemini] all models failed (${tried.join(", ")}) — retrying in ${delay} ms`);
    await sleep(delay);
  }
  throw lastErr;
}

/**
 * Same as streamGemini, but returns the full text.
 * An overloaded model can also cut a reply off part-way (503 mid-stream). Since nothing has been shown yet,
 * that model is set aside and the whole request starts again on the next one.
 */
export async function generateGemini(opts: Opts) {
  const deadline = opts.deadline ?? Date.now() + Math.min(opts.totalMs ?? 90_000, MAX_CALL_MS);
  for (let attempt = 0; ; attempt++) {
    const { model, chunks } = await streamGemini({ ...opts, deadline });
    let text = "";
    try {
      for await (const c of chunks) text += c;
      return { model, text };
    } catch (err) {
      const s = statusOf(err);
      if (!worthAnotherRound(err) || attempt >= 5) throw err;
      if (Date.now() + MIN_ATTEMPT_MS > deadline) throw isTimeout(err) ? outOfTime() : err;
      benchedUntil.set(model, Date.now() + benchFor(err));
      console.warn(`[gemini] ${model} broke off mid-answer (${s ?? (err as Error).name}) — starting again on the next model`);
    }
  }
}
