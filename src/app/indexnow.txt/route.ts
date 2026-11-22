import { indexNowKey } from "@/lib/indexnow";

/** IndexNow key file — search engines fetch it to confirm pings come from this site (see src/lib/indexnow.ts). */
export async function GET() {
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
