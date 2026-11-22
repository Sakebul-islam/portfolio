/**
 * Which files the Media library accepts, and how to recognise each one by its CONTENT (magic bytes),
 * not just its name. Shared by the browser (pre-check before upload) and the server (re-check after).
 *
 * Only passive formats are allowed: images, video, audio and documents. Anything that can run code
 * (scripts, executables, HTML, SVG, archives…) is refused.
 */
export type MediaKind = "image" | "video" | "audio" | "document";
/** Cloudinary resource type the file is stored as. */
export type ResourceType = "image" | "video" | "raw";

type Rule = { kind: MediaKind; resource: ResourceType; mime: string; maxMb: number; sniff: (b: Uint8Array) => boolean };

const at = (b: Uint8Array, offset: number, ...bytes: number[]) => bytes.every((x, i) => b[offset + i] === x);
const ascii = (b: Uint8Array, offset: number, s: string) => at(b, offset, ...[...s].map((c) => c.charCodeAt(0)));
/** ISO-BMFF ("....ftyp<brand>") — MP4 / MOV / M4A / AVIF. */
const ftyp = (b: Uint8Array, brands: string[]) => ascii(b, 4, "ftyp") && brands.some((x) => ascii(b, 8, x));
const zip = (b: Uint8Array) => at(b, 0, 0x50, 0x4b, 0x03, 0x04);
/** Office Open XML (docx/xlsx/pptx) is a zip whose entries mention [Content_Types].xml / the app folder. */
const ooxml = (folder: string) => (b: Uint8Array) => {
  if (!zip(b)) return false;
  const head = new TextDecoder("latin1").decode(b.subarray(0, 4096));
  return head.includes("[Content_Types].xml") || head.includes(`${folder}/`);
};
/** Plain text: valid UTF-8, no NUL / control bytes, and not a script (#! shebang, HTML or script tags). */
const text = (b: Uint8Array) => {
  if (b.some((x) => x === 0 || (x < 9) || (x > 13 && x < 32 && x !== 27))) return false;
  let s: string;
  try {
    s = new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    // A 4 KB slice may cut a multi-byte character at the end — retry without the last 3 bytes.
    try {
      s = new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, Math.max(0, b.length - 3)));
    } catch {
      return false;
    }
  }
  return !/^\s*#!/.test(s) && !/<\s*(script|html|svg|iframe|object|embed)\b/i.test(s);
};

const MP3 = (b: Uint8Array) => ascii(b, 0, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);

export const MEDIA_RULES: Record<string, Rule> = {
  // Images
  jpg: { kind: "image", resource: "image", mime: "image/jpeg", maxMb: 10, sniff: (b) => at(b, 0, 0xff, 0xd8, 0xff) },
  jpeg: { kind: "image", resource: "image", mime: "image/jpeg", maxMb: 10, sniff: (b) => at(b, 0, 0xff, 0xd8, 0xff) },
  png: { kind: "image", resource: "image", mime: "image/png", maxMb: 10, sniff: (b) => at(b, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) },
  gif: { kind: "image", resource: "image", mime: "image/gif", maxMb: 10, sniff: (b) => ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a") },
  webp: { kind: "image", resource: "image", mime: "image/webp", maxMb: 10, sniff: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP") },
  avif: { kind: "image", resource: "image", mime: "image/avif", maxMb: 10, sniff: (b) => ftyp(b, ["avif", "avis"]) },
  // Video
  mp4: { kind: "video", resource: "video", mime: "video/mp4", maxMb: 100, sniff: (b) => ascii(b, 4, "ftyp") },
  m4v: { kind: "video", resource: "video", mime: "video/x-m4v", maxMb: 100, sniff: (b) => ascii(b, 4, "ftyp") },
  mov: { kind: "video", resource: "video", mime: "video/quicktime", maxMb: 100, sniff: (b) => ascii(b, 4, "ftyp") || ascii(b, 4, "moov") || ascii(b, 4, "wide") || ascii(b, 4, "mdat") },
  webm: { kind: "video", resource: "video", mime: "video/webm", maxMb: 100, sniff: (b) => at(b, 0, 0x1a, 0x45, 0xdf, 0xa3) },
  // Audio (Cloudinary stores audio as "video")
  mp3: { kind: "audio", resource: "video", mime: "audio/mpeg", maxMb: 100, sniff: MP3 },
  wav: { kind: "audio", resource: "video", mime: "audio/wav", maxMb: 100, sniff: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE") },
  ogg: { kind: "audio", resource: "video", mime: "audio/ogg", maxMb: 100, sniff: (b) => ascii(b, 0, "OggS") },
  m4a: { kind: "audio", resource: "video", mime: "audio/mp4", maxMb: 100, sniff: (b) => ascii(b, 4, "ftyp") },
  aac: { kind: "audio", resource: "video", mime: "audio/aac", maxMb: 100, sniff: (b) => b[0] === 0xff && (b[1] & 0xf6) === 0xf0 },
  flac: { kind: "audio", resource: "video", mime: "audio/flac", maxMb: 100, sniff: (b) => ascii(b, 0, "fLaC") },
  // Documents (stored as plain files)
  pdf: { kind: "document", resource: "raw", mime: "application/pdf", maxMb: 10, sniff: (b) => ascii(b, 0, "%PDF-") },
  docx: { kind: "document", resource: "raw", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", maxMb: 10, sniff: ooxml("word") },
  xlsx: { kind: "document", resource: "raw", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", maxMb: 10, sniff: ooxml("xl") },
  pptx: { kind: "document", resource: "raw", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", maxMb: 10, sniff: ooxml("ppt") },
  txt: { kind: "document", resource: "raw", mime: "text/plain", maxMb: 10, sniff: text },
  csv: { kind: "document", resource: "raw", mime: "text/csv", maxMb: 10, sniff: text },
};

export const ACCEPT = Object.keys(MEDIA_RULES).map((e) => `.${e}`).join(",");

/** Lower-case extension of a file name ("" if none). */
export const extOf = (name: string) => (/\.([a-z0-9]{2,5})$/i.exec(name.trim())?.[1] ?? "").toLowerCase();

/** Checks a file by name, size and its first bytes (≥ 16, ideally 4 KB). Returns the rule, or an error message. */
export function checkFile(name: string, size: number, head: Uint8Array): { ok: true; ext: string; rule: Rule } | { ok: false; error: string } {
  const ext = extOf(name);
  const rule = MEDIA_RULES[ext];
  if (!rule) return { ok: false, error: `“.${ext || "?"}” files aren't allowed. Allowed: images, video, audio, PDF and Office documents, TXT/CSV.` };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: "That file is empty." };
  if (size > rule.maxMb * 1024 * 1024) return { ok: false, error: `${ext.toUpperCase()} files can be up to ${rule.maxMb} MB.` };
  if (!rule.sniff(head)) return { ok: false, error: `That file isn't really a .${ext} — its content doesn't match the file type, so it was refused.` };
  return { ok: true, ext, rule };
}

/** "My Report (final).pdf" → "my-report-final" (safe for URLs; never empty). */
export const slugName = (name: string) =>
  name
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "file";
