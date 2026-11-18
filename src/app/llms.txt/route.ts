import { buildLlmsTxt } from "@/lib/llms";

// https://llmstxt.org — a concise, factual summary of this site for AI assistants.
export async function GET() {
  return new Response(await buildLlmsTxt(false), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
