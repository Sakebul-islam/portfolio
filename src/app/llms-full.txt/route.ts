import { buildLlmsTxt } from "@/lib/llms";

// Everything in /llms.txt plus the full text of every blog post.
export async function GET() {
  return new Response(await buildLlmsTxt(true), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
