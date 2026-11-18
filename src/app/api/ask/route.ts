import { GoogleGenAI } from "@google/genai";
import { buildSystemPrompt } from "@/lib/knowledge";
import { ipFromRequest, rateLimit, waitText } from "@/lib/security";
import { getSetting } from "@/lib/settings";

// Runs on the server only — the API key never reaches the browser.
// (POST handlers are always dynamic and run on Node.js by default.)

// Tried in order; if one is overloaded or unavailable, the next one answers.
const FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
];
const MAX_QUESTION = 400;
const MAX_TURNS = 6;

type Turn = { role: "user" | "assistant"; text: string };


function json(body: unknown, status: number) {
  return Response.json(body, { status });
}

export async function POST(req: Request) {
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

  const ai = new GoogleGenAI({ apiKey: key });
  const today = new Date().toLocaleDateString("en-US", { timeZone: "Asia/Dhaka", dateStyle: "long" });

  const contents = [
    ...history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] })),
    { role: "user", parts: [{ text: question }] },
  ];
  const systemInstruction = await buildSystemPrompt(today);

  let stream: Awaited<ReturnType<typeof ai.models.generateContentStream>> | null = null;
  for (const model of [...new Set([await getSetting("ai.model"), ...FALLBACK_MODELS])].filter(Boolean)) {
    try {
      stream = await ai.models.generateContentStream({
        model,
        contents,
        // 20 s per model, so a busy model fails fast and the next one is tried.
        config: { systemInstruction, temperature: 0.6, maxOutputTokens: 400, abortSignal: AbortSignal.timeout(20_000) },
      });
      break;
    } catch (err) {
      const status = (err as { status?: number }).status;
      console.warn(`[ask] ${model} failed (${status ?? "error"}) — trying next model`);
      if (status && ![404, 429, 500, 503].includes(status)) break; // e.g. bad key: don't keep trying
    }
  }
  if (!stream) return json({ error: "AI unavailable", fallback: true }, 502);
  const chunks = stream;

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of chunks) {
          const text = chunk.text;
          if (text) controller.enqueue(encoder.encode(text));
        }
      } catch (err) {
        console.error("[ask] stream error", err);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
