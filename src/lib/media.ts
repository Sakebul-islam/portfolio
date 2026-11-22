import "server-only";
import { randomBytes } from "node:crypto";
import { purgeCache } from "@netlify/functions";
import { ROOT_FOLDER, creds, sign } from "./cloudinary";
import { getSetting } from "./settings";
import { MEDIA_RULES, checkFile, extOf, slugName, type MediaKind, type ResourceType } from "./media-types";

/**
 * Media library: files uploaded by the admin to Cloudinary under portfolio/media/, each with a
 * shareable link on the site's own domain (/files/<type>/<name>).
 *
 * Safety: the browser checks a file's real content before uploading; the server signs an upload with
 * a name IT chooses (no overwriting, fixed folder, allowed formats only), and after the upload re-checks
 * what Cloudinary actually stored — anything that doesn't match is deleted at once.
 */
export const MEDIA_FOLDER = `${ROOT_FOLDER}/media`;

export type MediaItem = {
  id: string; // Cloudinary public_id
  name: string; // file name in the link, e.g. "my-report-x7k2.pdf"
  kind: MediaKind;
  resource: ResourceType;
  format: string;
  bytes: number;
  createdAt: string;
  url: string; // Cloudinary URL
  share: string; // https://<site>/files/<t>/<name>
  download: string; // same, as a download
  width?: number;
  height?: number;
};

const TYPE_CODE: Record<ResourceType, string> = { image: "i", video: "v", raw: "r" };
export const RESOURCE_BY_CODE: Record<string, ResourceType> = { i: "image", v: "video", r: "raw" };

/** Name part of a public id we created: lower-case words, a dash and an 8-char random tag, plus .ext for raw. */
export const NAME_RE = /^[a-z0-9-]{1,60}-[a-z0-9]{8}(?:\.[a-z0-9]{2,5})?$/;

async function siteUrl() {
  return ((await getSetting("seo.siteUrl")) || "https://sakebul.com").replace(/\/$/, "");
}

/** Signed parameters for ONE browser → Cloudinary upload, after the browser's own content check. */
export async function signUpload(fileName: string, size: number, head: Uint8Array) {
  const c = await creds();
  if (!c) throw new Error("Cloudinary isn't configured (Settings → Media).");
  const check = checkFile(fileName, size, head);
  if (!check.ok) throw new Error(check.error);
  const { ext, rule } = check;
  const tag = randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").padEnd(8, "x").slice(0, 8);
  // Raw files keep their extension in the id; images/video get theirs from Cloudinary's detected format.
  const name = `${slugName(fileName)}-${tag}${rule.resource === "raw" ? `.${ext}` : ""}`;
  const params: Record<string, string | number> = {
    // `folder` (not a path in public_id) — on accounts with Cloudinary's "dynamic folders" only this puts the
    // file in portfolio/media in the Media Library; the id still becomes portfolio/media/<name> either way.
    folder: MEDIA_FOLDER,
    public_id: name,
    timestamp: Math.round(Date.now() / 1000),
    overwrite: "false",
  };
  // Cloudinary itself rejects image/video uploads whose real format isn't on this list.
  if (rule.resource !== "raw") {
    const formats = Object.entries(MEDIA_RULES).filter(([, r]) => r.resource === rule.resource).map(([e, r]) => r.cloud ?? e);
    params.allowed_formats = [...new Set(formats)].join(",");
  }
  // Formats browsers can't play: Cloudinary starts making the MP4/MP3 copy right away (in the background),
  // so even a large file plays the first time someone opens its link.
  if (rule.play) {
    params.eager = playTransform(rule.play);
    params.eager_async = "true";
  }
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${c.cloud}/${rule.resource}/upload`,
    resource: rule.resource,
    fields: { ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: c.apiKey, signature: sign(params, c.secret) },
  };
}

const basic = (c: { apiKey: string; secret: string }) => `Basic ${Buffer.from(`${c.apiKey}:${c.secret}`).toString("base64")}`;

/**
 * Signed, short-lived API download link for a document. Works even when the Cloudinary account blocks
 * public PDF delivery (the default "deny PDF and ZIP" setting), so checks and share links never depend on it.
 */
async function signedRawDownload(publicId: string, ttlSec = 3600, attachment = false) {
  const c = await creds();
  if (!c) throw new Error("Cloudinary isn't configured.");
  const now = Math.round(Date.now() / 1000);
  const params: Record<string, string | number> = { expires_at: now + ttlSec, public_id: publicId, timestamp: now, type: "upload", ...(attachment ? { attachment: "true" } : {}) };
  const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: c.apiKey, signature: sign(params, c.secret) });
  return `https://api.cloudinary.com/v1_1/${c.cloud}/raw/download?${qs}`;
}

/** First `max` bytes of a URL's body (stops reading after that). */
async function firstBytes(url: string, max = 4096) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const out = new Uint8Array(Math.min(size, max));
  let o = 0;
  for (const c of chunks) {
    out.set(c.subarray(0, out.length - o), o);
    o += c.byteLength;
    if (o >= out.length) break;
  }
  return out;
}

type CloudResource = {
  public_id: string;
  format?: string;
  bytes: number;
  created_at: string;
  secure_url: string;
  resource_type: ResourceType;
  width?: number;
  height?: number;
};

function toItem(r: CloudResource, site: string): MediaItem | null {
  const tail = r.public_id.slice(MEDIA_FOLDER.length + 1);
  let ext = r.resource_type === "raw" ? extOf(tail) : (r.format ?? "").toLowerCase();
  // Cloudinary reports WMA audio as "wmv" — an audio-only file (no picture size) is really .wma.
  if (r.resource_type === "video" && ext === "wmv" && !r.width) ext = "wma";
  const rule = MEDIA_RULES[ext];
  if (!rule || !r.public_id.startsWith(`${MEDIA_FOLDER}/`)) return null;
  const name = r.resource_type === "raw" ? tail : `${tail}.${ext}`;
  const share = `${site}/files/${TYPE_CODE[r.resource_type]}/${name}`;
  return {
    id: r.public_id,
    name,
    kind: rule.kind,
    resource: r.resource_type,
    format: ext,
    bytes: r.bytes,
    createdAt: r.created_at,
    url: r.secure_url,
    share,
    download: `${share}/raw?download=1`,
    width: r.width,
    height: r.height,
  };
}

async function fetchResource(resource: ResourceType, publicId: string): Promise<CloudResource | null> {
  const c = await creds();
  if (!c) return null;
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/resources/${resource}/upload/${publicId.split("/").map(encodeURIComponent).join("/")}`, {
    headers: { Authorization: basic(c) },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cloudinary HTTP ${res.status}`);
  return (await res.json()) as CloudResource;
}

/**
 * After the browser's upload: looks up what Cloudinary really stored and checks it again —
 * the detected format for images/video/audio, and the real first bytes for documents.
 * Anything that doesn't pass is deleted immediately.
 */
export async function verifyUpload(resource: ResourceType, publicId: string): Promise<MediaItem> {
  if (!["image", "video", "raw"].includes(resource) || !publicId.startsWith(`${MEDIA_FOLDER}/`) || !NAME_RE.test(publicId.slice(MEDIA_FOLDER.length + 1))) {
    throw new Error("Unknown upload.");
  }
  const r = await fetchResource(resource, publicId);
  if (!r) throw new Error("The upload wasn't found — please try again.");
  const item = toItem(r, await siteUrl());
  let problem = item ? "" : "That file type isn't allowed.";
  if (item && resource === "raw") {
    // Documents aren't decoded by Cloudinary — read their first 4 KB and check the real content.
    try {
      const head = await firstBytes(await signedRawDownload(publicId, 300));
      const check = checkFile(item.name, r.bytes, head);
      if (!check.ok) problem = check.error;
    } catch {
      problem = "Couldn't check the uploaded file.";
    }
  } else if (item) {
    const rule = MEDIA_RULES[item.format];
    if (r.bytes > rule.maxMb * 1024 * 1024) problem = `${item.format.toUpperCase()} files can be up to ${rule.maxMb} MB.`;
  }
  if (problem) {
    await deleteMedia(resource, publicId).catch(() => {});
    throw new Error(problem);
  }
  return item!;
}

/** Everything in the media folder, newest first. */
export async function listMedia(): Promise<MediaItem[]> {
  const c = await creds();
  if (!c) return [];
  const site = await siteUrl();
  const all: MediaItem[] = [];
  for (const resource of ["image", "video", "raw"] as const) {
    let cursor = "";
    for (let page = 0; page < 5; page++) {
      const u = new URL(`https://api.cloudinary.com/v1_1/${c.cloud}/resources/${resource}/upload`);
      u.searchParams.set("prefix", `${MEDIA_FOLDER}/`);
      u.searchParams.set("max_results", "500");
      if (cursor) u.searchParams.set("next_cursor", cursor);
      const res = await fetch(u, { headers: { Authorization: basic(c) }, cache: "no-store" });
      if (!res.ok) throw new Error(`Cloudinary HTTP ${res.status}`);
      const out = (await res.json()) as { resources?: CloudResource[]; next_cursor?: string };
      for (const r of out.resources ?? []) {
        const item = toItem({ ...r, resource_type: resource }, site);
        if (item) all.push(item);
      }
      if (!out.next_cursor) break;
      cursor = out.next_cursor;
    }
  }
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Deletes one file from the media folder (and Cloudinary's CDN cache). */
export async function deleteMedia(resource: ResourceType, publicId: string) {
  const c = await creds();
  if (!c) throw new Error("Cloudinary isn't configured.");
  if (!["image", "video", "raw"].includes(resource) || !publicId.startsWith(`${MEDIA_FOLDER}/`)) throw new Error("Unknown file.");
  const timestamp = Math.round(Date.now() / 1000);
  const params = { invalidate: "true", public_id: publicId, timestamp };
  const body = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: c.apiKey, signature: sign(params, c.secret) });
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloud}/${resource}/destroy`, { method: "POST", body });
  const out = (await res.json().catch(() => ({}))) as { result?: string };
  if (out.result !== "ok" && out.result !== "not found") throw new Error("Cloudinary didn't delete it.");
  // The site's CDN keeps copies of /files/…/raw — drop them so the old link stops working right away.
  await purgeCache({ tags: [mediaCacheTag(publicId.slice(MEDIA_FOLDER.length + 1))] }).catch(() => {
    // Not on Netlify (local dev) — nothing cached to purge.
  });
}

/** CDN cache tag for one shared file (lets a delete purge just that file's cached copies). */
export function mediaCacheTag(name: string) {
  return `media-${name.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
}

/** A share link's file (/files/<code>/<name>), validated — or null if it isn't a valid name in our media folder. */
export function shareInfo(code: string, rawName: string) {
  let name: string;
  try {
    name = decodeURIComponent(rawName).toLowerCase();
  } catch {
    return null;
  }
  const resource = RESOURCE_BY_CODE[code];
  const ext = extOf(name);
  const rule = MEDIA_RULES[ext];
  if (!resource || !rule || rule.resource !== resource || !NAME_RE.test(resource === "raw" ? name : name.replace(/\.[a-z0-9]{2,5}$/, ""))) return null;
  return { code, name, ext, resource, kind: rule.kind, mime: rule.mime, play: rule.play };
}

/** Transformation for the browser-playable copy — the eager copy and the viewer's URL must match exactly. */
const PLAY_T = "q_auto";
const playTransform = (play: "mp4" | "mp3") => `${PLAY_T}/${play}`;

/** A share link's file as Cloudinary names it: raw files keep their name; images/video use Cloudinary's format. */
function cloudPath(info: { name: string; ext: string; resource: string }) {
  if (info.resource === "raw") return `${MEDIA_FOLDER}/${info.name}`;
  const id = info.name.slice(0, -(info.ext.length + 1));
  return `${MEDIA_FOLDER}/${id}.${MEDIA_RULES[info.ext]?.cloud ?? info.ext}`;
}

/** The browser-playable copy of a video/audio file that browsers can't play as-is (else null). */
export async function playableShare(code: string, rawName: string) {
  const info = shareInfo(code, rawName);
  if (!info?.play) return null;
  const c = await creds();
  if (!c) return null;
  return `https://res.cloudinary.com/${c.cloud}/video/upload/${PLAY_T}/${cloudPath(info).replace(/\.[a-z0-9]+$/, `.${info.play}`)}`;
}

/**
 * Does a share link's file exist? true / false, or null when it can't be told right now (Cloudinary
 * unreachable or not configured) — callers then let the page decide rather than show a false 404.
 * Images/video: a HEAD on the CDN copy. Documents: the same, falling back to the Admin API when the
 * account blocks public delivery of that type (PDF/ZIP → 401).
 */
export async function shareExists(code: string, rawName: string): Promise<boolean | null> {
  const info = shareInfo(code, rawName);
  if (!info) return false;
  const c = await creds().catch(() => null);
  if (!c) return null;
  try {
    const head = await fetch(`https://res.cloudinary.com/${c.cloud}/${info.resource}/upload/${cloudPath(info)}`, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (head.ok) return true;
    if (head.status === 404) return false;
    const id = info.resource === "raw" ? info.name : info.name.replace(/\.[a-z0-9]{2,5}$/, "");
    return (await fetchResource(info.resource as ResourceType, `${MEDIA_FOLDER}/${id}`)) !== null;
  } catch {
    return null;
  }
}

/** Where a share link's bytes live on Cloudinary (optionally as a download). null if it isn't one of ours. */
export async function resolveShare(code: string, rawName: string, download: boolean) {
  const info = shareInfo(code, rawName);
  if (!info) return null;
  const { resource, name } = info;
  const c = await creds();
  if (!c) return null;
  if (resource === "raw") {
    const direct = `https://res.cloudinary.com/${c.cloud}/raw/upload/${MEDIA_FOLDER}/${name}`;
    if (!download) {
      // Opens in the browser when Cloudinary allows public delivery of this type…
      const head = await fetch(direct, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (head?.ok) return direct;
      if (head?.status === 404) return null;
    }
    // …otherwise (e.g. the account blocks PDF delivery) a fresh, signed one-hour download link.
    return signedRawDownload(`${MEDIA_FOLDER}/${name}`, 3600, download);
  }
  // Images/video: the id + its format extension.
  const flags = download ? "fl_attachment/" : "";
  return `https://res.cloudinary.com/${c.cloud}/${resource}/upload/${flags}${cloudPath(info)}`;
}
