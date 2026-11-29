import "server-only";

/**
 * Downloads an image the site itself hosts on Cloudinary — and nothing else. Used where the server fetches a
 * stored URL (post covers for the OG image and LinkedIn), so a bad or tampered URL can't make the server
 * request internal addresses (SSRF) or pull a huge file into memory.
 *
 * - only https://res.cloudinary.com/…
 * - no redirects
 * - image/* content types only
 * - the body is streamed with a hard byte cap
 */
export async function fetchCloudinaryImage(
  url: string,
  { maxBytes = 10 * 1024 * 1024, timeoutMs = 15_000, types = /^image\/(jpeg|png|webp|gif|avif)$/ } = {},
): Promise<{ type: string; bytes: Buffer } | null> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "res.cloudinary.com" || u.port || u.username || u.password) return null;
  // Our own Cloudinary account only (when it's known from the environment).
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (cloud && !u.pathname.startsWith(`/${cloud}/`)) return null;

  const res = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!res.ok || !types.test(type) || !res.body) return null;
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return null;

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return { type, bytes: Buffer.concat(chunks) };
}
