/**
 * How a stored Media file maps to its share link and back — pure functions (no network, no secrets),
 * shared by the server code and the file-type test script (scripts/test-media-types.ts).
 */
import { MEDIA_RULES, extOf, slugName, type MediaKind, type ResourceType } from "./media-types";

/** Cloudinary folder for Media files (ROOT_FOLDER "portfolio" + "/media"). */
export const MEDIA_FOLDER = "portfolio/media";

export const TYPE_CODE: Record<ResourceType, string> = { image: "i", video: "v", raw: "r" };
export const RESOURCE_BY_CODE: Record<string, ResourceType> = { i: "image", v: "video", r: "raw" };

/** Name part of a public id we created: lower-case words, a dash and an 8-char random tag, plus .ext for raw. */
export const NAME_RE = /^[a-z0-9-]{1,60}-[a-z0-9]{8}(?:\.[a-z0-9]{2,5})?$/;

/** Transformation for the browser-playable copy — the eager copy made at upload and the viewer's URL must match. */
export const PLAY_T = "q_auto";
export const playTransform = (play: "mp4" | "mp3") => `${PLAY_T}/${play}`;

/** Audio extension for an audio-only file in a video container (MP4 family → M4A, WMV → WMA, others → MP3). */
export function audioExt(ext: string) {
  if (["mp4", "m4v", "mov", "3gp", "3g2"].includes(ext)) return "m4a";
  if (ext === "wmv") return "wma";
  return "mp3"; // WebM, MKV, AVI, FLV, MPEG, TS… — delivered as Cloudinary's MP3 copy
}

/** Tag put on audio files whose only "picture" is embedded cover art (Cloudinary reports those as video). */
export const AUDIO_TAG = "audio";
/** Codecs of a single still picture — a "video" stream in one of these is cover art, not video. */
const STILL_CODECS = new Set(["png", "mjpeg", "jpeg", "bmp", "gif", "webp", "tiff"]);
/** From Cloudinary's media metadata: is this "video" really audio with cover art? */
export const isCoverArtOnly = (meta: { has_video?: boolean; has_audio?: boolean; codec?: string }) =>
  Boolean(meta.has_audio && meta.has_video && STILL_CODECS.has((meta.codec ?? "").toLowerCase()));

/**
 * The extension a stored file is shared under. Raw files keep their own; images/video use the format
 * Cloudinary detected — except audio in a video container (no picture at all, or tagged as audio because its
 * picture is only cover art), which is shared as audio: an .m4a recording is often reported as "mp4",
 * WMA as "wmv", a voice note as "3gp".
 */
export function shareExt(resource: ResourceType, format: string | undefined, width: number | undefined, tail: string, tags: string[] = []) {
  let ext = resource === "raw" ? extOf(tail) : (format ?? "").toLowerCase();
  const audioOnly = !width || tags.includes(AUDIO_TAG);
  if (resource === "video" && audioOnly && MEDIA_RULES[ext]?.kind === "video") ext = audioExt(ext);
  return ext;
}

export type ShareInfo = { code: string; name: string; ext: string; resource: ResourceType; kind: MediaKind; mime: string; play?: "mp4" | "mp3" };

/** A share link's file (/files/<code>/<name>), validated — or null if it isn't a valid name in our media folder. */
export function shareInfo(code: string, rawName: string): ShareInfo | null {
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

/** The file's path on Cloudinary: raw files keep their name; images/video are the id + a format Cloudinary delivers. */
export function cloudPath(info: Pick<ShareInfo, "name" | "ext" | "resource">) {
  if (info.resource === "raw") return `${MEDIA_FOLDER}/${info.name}`;
  const id = info.name.slice(0, -(info.ext.length + 1));
  return `${MEDIA_FOLDER}/${id}.${MEDIA_RULES[info.ext]?.cloud ?? info.ext}`;
}

/** Path (after /video/upload/) of the browser-playable copy, for formats browsers can't play as-is; else null. */
export function playPath(info: Pick<ShareInfo, "name" | "ext" | "resource" | "play">) {
  return info.play ? `${PLAY_T}/${cloudPath(info).replace(/\.[a-z0-9]+$/, `.${info.play}`)}` : null;
}

/**
 * The (to-be-signed) Cloudinary upload parameters for one Media file. `tag` is the random 8-char suffix that
 * makes the name unguessable and unique; `ext`/`rule` come from checkFile() on the file's real content.
 */
export function uploadParams(fileName: string, ext: string, rule: (typeof MEDIA_RULES)[string], tag: string, timestamp: number) {
  // Raw files keep their extension in the id; images/video get theirs from Cloudinary's detected format.
  const name = `${slugName(fileName)}-${tag}${rule.resource === "raw" ? `.${ext}` : ""}`;
  const params: Record<string, string | number> = {
    // `folder` (not a path in public_id) — on accounts with Cloudinary's "dynamic folders" only this puts the
    // file in portfolio/media in the Media Library; the id still becomes portfolio/media/<name> either way.
    folder: MEDIA_FOLDER,
    public_id: name,
    timestamp,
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
  return params;
}
