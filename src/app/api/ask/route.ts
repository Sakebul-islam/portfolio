import { after } from "next/server";
import { streamGemini } from "@/lib/gemini";
import { buildSystemPrompt } from "@/lib/knowledge";
import { ipFromRequest, rateLimit, waitText } from "@/lib/security";
import { getSetting } from "@/lib/settings";
import { logChat, replyAnswered } from "@/lib/features/ai-insights";

// Runs on the server only — the API key never reaches the browser.
// (POST handlers are always dynamic and run on Node.js by default.)

const MAX_QUESTION = 400;
const MAX_TURNS = 6;

type Turn = { role: "user" | "assistant"; text: string };


function json(body: unknown, status: number) {
  return Response.json(body, { status });
}

export async function POST(req: Request) {
  const started = Date.now();
  // Admin Settings → PORTFOLIO_GEMINI_API_KEY → GEMINI_API_KEY
  const key = await getSetting("ai.geminiKey");
  if (!key) return json({ error: "AI not configured", fallback: true }, 503);

  const ip = ipFromRequest(req);
  const [perIp, daily] = await Promise.all([rateLimit(`ask:${ip}`, 12, 60), rateLimit("ask:global:day", 400, 86_400)]);
  if (!perIp.ok) return json({ error: `Too many questions — try again in ${waitText(perIp.retryAfterSec)}.`, fallback: true }, 429);
  if (!daily.ok) return json({ error: "The assistant is resting for today.", fallback: true }, 429);

  let question = "";
  let history: Turn[] = [];
  try {
    const body = await req.json();
    question = String(body?.question ?? "").trim().slice(0, MAX_QUESTION);
    if (Array.isArray(body?.history)) {
      history = body.history
        .filter((t: Turn) => (t?.role === "user" || t?.role === "assistant") && typeof t?.text === "string")
        .slice(-MAX_TURNS)
        .map((t: Turn) => ({ role: t.role, text: t.text.slice(0, 800) }));
    }
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  if (!question) return json({ error: "Empty question" }, 400);

  const today = new Date().toLocaleDateString("en-US", { timeZone: "Asia/Dhaka", dateStyle: "long" });
  const contents = [
    ...history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] })),
    { role: "user", parts: [{ text: question }] },
  ];
  const systemInstruction = await buildSystemPrompt(today);

  let chunks: AsyncGenerator<string>;
  let model = "";
  try {
    // Fastest reliable model first; a model that hasn't started answering in 6 s is skipped.
    ({ model, chunks } = await streamGemini({
      apiKey: key,
      contents,
      config: { systemInstruction, temperature: 0.6, maxOutputTokens: 400 },
      firstTokenMs: 6_000,
      totalMs: 30_000,
    }));
  } catch {
    // Admin → AI insights: count it as a question the assistant couldn't answer.
    const ms = Date.now() - started;
    after(() => logChat({ question, reply: "", answered: false, model: "", ms }));
    return json({ error: "AI unavailable", fallback: true }, 502);
  }

  // Collect the reply while streaming (chunks go out immediately) and log it once the stream is done.
  // `after` keeps the serverless function alive until the log is written; logChat never throws.
  let reply = "";
  let ms = 0;
  let done!: () => void;
  const finished = new Promise<void>((resolve) => (done = resolve));
  after(async () => {
    await finished;
    try {
      await logChat({ question, reply, answered: await replyAnswered(reply), model, ms });
    } catch (err) {
      console.warn("[ask] chat log failed", (err as Error).message);
    }
  });

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const text of chunks) {
          controller.enqueue(encoder.encode(text));
          reply += text;
        }
      } catch (err) {
        console.error("[ask] stream error", err);
      } finally {
        ms = Date.now() - started;
        try {
          controller.close();
        } catch {
          /* visitor closed the chat mid-answer */
        }
        done();
      }
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
