import "server-only";
import { createHash } from "node:crypto";
import { eq, like, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "./settings";

/** Every asset this site uploads lives under this Cloudinary folder. */
export const ROOT_FOLDER = "portfolio";

/** Credentials from Admin → Settings (falls back to CLOUDINARY_* in .env.local). */
export async function creds() {
  const s = await getSettings(["media.cloudName", "media.apiKey", "media.apiSecret"]);
  const cloud = s["media.cloudName"];
  const apiKey = s["media.apiKey"];
  const secret = s["media.apiSecret"];
  return cloud && apiKey && secret ? { cloud, apiKey, secret } : null;
}

/** Cloudinary signature: SHA-1 of alphabetically-sorted params joined with &, plus the API secret. */
export function sign(params: Record<string, string | number>, secret: string) {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(base + secret).digest("hex");
}

/**
 * Server-side upload of a remote URL or a data: URI into portfolio/<sub>/<publicId>.
 * Used by the auto-blog for cover images. Returns the delivery URL.
 */
export async function uploadRemote(file: string, sub: "blog" | "projects", publicId: string) {
  const c = await creds();
  if (!c) throw new Error("Cloudinary isn't configured (Settings → Media).");
  const params = { folder: `${ROOT_FOLDER}/${sub}`, public_id: publicId.slice(0, 100), timestamp: Math.round(Date.now() / 1000), overwrite: "true" };
  const body = new FormData();
  body.append("file", file);
  for (const [k, v] of Object.entries(params)) body.append(k, String(v));
  body.append("api_key", c.apiKey);
  body.append("signature", sign(params, c.secret));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/image/upload`, { method: "POST", body, signal: AbortSignal.timeout(25_000) });
  const out = (await res.json()) as { secure_url?: string; error?: { message?: string } };
  if (!res.ok || !out.secure_url) throw new Error(out.error?.message || `Cloudinary HTTP ${res.status}`);
  return out.secure_url;
}

/** Like uploadRemote, but also returns the stored image's size (to reject logos, icons and tiny images). */
export async function uploadRemoteInfo(file: string, sub: "blog" | "projects", publicId: string) {
  const c = await creds();
  if (!c) throw new Error("Cloudinary isn't configured (Settings → Media).");
  const params = { folder: `${ROOT_FOLDER}/${sub}`, public_id: publicId.slice(0, 100), timestamp: Math.round(Date.now() / 1000), overwrite: "true" };
  const body = new FormData();
  body.append("file", file);
  for (const [k, v] of Object.entries(params)) body.append(k, String(v));
  body.append("api_key", c.apiKey);
  body.append("signature", sign(params, c.secret));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/image/upload`, { method: "POST", body, signal: AbortSignal.timeout(25_000) });
  const out = (await res.json()) as { secure_url?: string; width?: number; height?: number; format?: string; error?: { message?: string } };
  if (!res.ok || !out.secure_url) throw new Error(out.error?.message || `Cloudinary HTTP ${res.status}`);
  return { url: out.secure_url, width: out.width ?? 0, height: out.height ?? 0, format: out.format ?? "" };
}

export async function uploadSignature(sub: "blog" | "projects") {
  const c = await creds();
  if (!c) return null;
  const timestamp = Math.round(Date.now() / 1000);
  const folder = `${ROOT_FOLDER}/${sub}`;
  return { cloud: c.cloud, apiKey: c.apiKey, timestamp, folder, signature: sign({ folder, timestamp }, c.secret) };
}

/**
 * Extracts the public_id from one of OUR delivery URLs, e.g.
 *   https://res.cloudinary.com/<cloud>/image/upload/v1712/portfolio/blog/abc.jpg → portfolio/blog/abc
 * Returns null for anything that isn't ours or isn't inside the portfolio/ folder.
 */
export function publicIdFromUrl(url: string | null | undefined, cloud: string) {
  if (!url) return null;
  const m = url.match(/^https:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(portfolio\/.+?)(?:\.[a-z0-9]+)?$/i);
  if (!m || m[1] !== cloud) return null;
  return m[2];
}

/** True if any post (cover OR an image inside its text) or project still uses this asset. */
async function stillUsed(url: string, publicId: string) {
  if (!db) return false;
  const [p] = await db
    .select({ id: schema.posts.id })
    .from(schema.posts)
    .where(or(eq(schema.posts.coverUrl, url), like(schema.posts.content, `%${publicId.replace(/[%_\\]/g, "\\$&")}%`)))
    .limit(1);
  if (p) return true;
  const [pr] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(or(eq(schema.projects.imageUrl, url)))
    .limit(1);
  return Boolean(pr);
}

/**
 * Best-effort delete of an old asset. Never throws — a failed cleanup must not break saving.
 * Only deletes assets on our own cloud, inside portfolio/, that nothing references any more.
 */
/** Every image of ours (this cloud, inside portfolio/) referenced in a post's Markdown. */
export async function ownImagesIn(markdown: string) {
  const c = await creds();
  if (!c) return [];
  const urls = markdown.match(/https:\/\/res\.cloudinary\.com\/[^\s)"'<>\]]+/g) ?? [];
  return [...new Set(urls)].filter((u) => publicIdFromUrl(u, c.cloud));
}

export async function destroyAsset(url: string | null | undefined) {
  const c = await creds();
  const publicId = c ? publicIdFromUrl(url, c.cloud) : null;
  if (!c || !publicId || !url) return;
  try {
    if (await stillUsed(url, publicId)) return;
    const timestamp = Math.round(Date.now() / 1000);
    const body = new URLSearchParams({
      public_id: publicId,
      timestamp: String(timestamp),
      invalidate: "true",
      api_key: c.apiKey,
      signature: sign({ invalidate: "true", public_id: publicId, timestamp }, c.secret),
    });
    const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/image/destroy`, { method: "POST", body });
    const out = await res.json().catch(() => ({}));
    if (out?.result !== "ok" && out?.result !== "not found") console.warn("[cloudinary] destroy", publicId, out);
  } catch (err) {
    console.warn("[cloudinary] destroy failed", publicId, (err as Error).message);
  }
}
