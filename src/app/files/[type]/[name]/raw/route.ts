import { mediaCacheTag, resolveShare, shareInfo } from "@/lib/media";

/**
 * The file itself, served from the site's own domain: /files/<i|v|r>/<name>/raw[?download=1]
 * The bytes are fetched from Cloudinary behind the scenes, so visitors never see a Cloudinary address.
 * Video/audio play in the viewer page (streamed by the player); a download of those goes to the file directly.
 */
const notFound = () => new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** The file's id inside the media folder (raw files keep their extension, images/video don't). */
const stripExt = (info: { name: string; resource: string }) => (info.resource === "raw" ? info.name : info.name.replace(/\.[a-z0-9]{2,5}$/, ""));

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
    // Browsers always re-check with the site; the site's CDN keeps a copy (tagged with the file) that
    // Admin → Media purges the moment the file is deleted.
    "Cache-Control": "public, max-age=0, must-revalidate",
    "Netlify-CDN-Cache-Control": "public, durable, max-age=86400",
    "Netlify-Cache-Tag": mediaCacheTag(stripExt(info)),
    "X-Robots-Tag": "noindex",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { status: 200, headers });
}
