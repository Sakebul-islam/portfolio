import { resolveShare } from "@/lib/media";

/**
 * Shareable link for a Media-library file: /files/<i|v|r>/<name>[?download=1]
 * → redirects to the file on Cloudinary. Only names in the site's own media folder resolve; anything
 * else is a plain 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ type: string; name: string }> }) {
  const { type, name } = await params;
  const download = new URL(req.url).searchParams.get("download") === "1";
  const target = await resolveShare(type, decodeURIComponent(name).toLowerCase(), download);
  if (!target) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(null, {
    status: 302,
    headers: { Location: target, "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" },
  });
}
