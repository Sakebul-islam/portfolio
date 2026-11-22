import { resolveShare, shareInfo } from "@/lib/media";

/**
 * The file itself, served from the site's own domain: /files/<i|v|r>/<name>/raw[?download=1]
 * The bytes are fetched from Cloudinary behind the scenes, so visitors never see a Cloudinary address.
 * Video/audio play in the viewer page (streamed by the player); a download of those goes to the file directly.
 */
const notFound = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(req: Request, { params }: { params: Promise<{ type: string; name: string }> }) {
  const { type, name } = await params;
  const info = shareInfo(type, name);
  if (!info) return notFound();
  const download = new URL(req.url).searchParams.get("download") === "1";

  // Large media isn't piped through the site's server — the browser gets it straight from the CDN.
  if (info.resource === "video") {
    const target = await resolveShare(type, name, download);
    return target ? Response.redirect(target, 302) : notFound();
  }

  const source = await resolveShare(type, name, false);
  if (!source) return notFound();
  const upstream = await fetch(source, { cache: "no-store", signal: AbortSignal.timeout(25_000) }).catch(() => null);
  if (!upstream?.ok || !upstream.body) return notFound();

  const headers = new Headers({
    // The type comes from our allow-list, never from the stored file — and browsers mustn't guess another one.
    "Content-Type": info.mime.startsWith("text/") ? `${info.mime}; charset=utf-8` : info.mime,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${info.name}"`,
    // Files are never overwritten, so the CDN can keep them; a deleted file disappears within a day.
    "Cache-Control": "public, max-age=3600",
    "CDN-Cache-Control": "public, max-age=86400",
    "X-Robots-Tag": "noindex",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { status: 200, headers });
}
