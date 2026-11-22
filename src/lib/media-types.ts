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

type Rule = {
  kind: MediaKind;
  resource: ResourceType;
  mime: string;
  maxMb: number;
  sniff: (b: Uint8Array) => boolean;
  /** Cloudinary's name for the format, when it differs from the extension (.wma is stored as "wmv"). */
  cloud?: string;
  /** Browsers can't play it as-is: viewers get Cloudinary's converted copy in this format instead. */
  play?: "mp4" | "mp3";
};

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
const ISO = (b: Uint8Array) => ascii(b, 4, "ftyp");
const QT = (b: Uint8Array) => ISO(b) || ["moov", "wide", "mdat", "free", "skip", "pnot"].some((t) => ascii(b, 4, t));
const EBML = (b: Uint8Array) => at(b, 0, 0x1a, 0x45, 0xdf, 0xa3); // Matroska / WebM
const ASF = (b: Uint8Array) => at(b, 0, 0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11); // WMV / WMA
const OGG = (b: Uint8Array) => ascii(b, 0, "OggS");
const MPEG_PS = (b: Uint8Array) => at(b, 0, 0x00, 0x00, 0x01, 0xba) || at(b, 0, 0x00, 0x00, 0x01, 0xb3);
/** MPEG transport stream: sync byte 0x47 every 188 bytes (.ts), or every 192 with a 4-byte prefix (.m2ts/.mts). */
const MPEG_TS = (b: Uint8Array) => (b[0] === 0x47 && (b.length < 189 || b[188] === 0x47)) || (b[4] === 0x47 && (b.length < 197 || b[196] === 0x47));
const AIFF = (b: Uint8Array) => ascii(b, 0, "FORM") && (ascii(b, 8, "AIFF") || ascii(b, 8, "AIFC"));
const ADTS = (b: Uint8Array) => (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) || ascii(b, 0, "ID3");

const video = (mime: string, sniff: Rule["sniff"], extra: Partial<Rule> = {}): Rule => ({ kind: "video", resource: "video", mime, maxMb: 100, sniff, ...extra });
// Cloudinary stores audio as "video".
const audio = (mime: string, sniff: Rule["sniff"], extra: Partial<Rule> = {}): Rule => ({ kind: "audio", resource: "video", mime, maxMb: 100, sniff, ...extra });

export const MEDIA_RULES: Record<string, Rule> = {
  // Images
  jpg: { kind: "image", resource: "image", mime: "image/jpeg", maxMb: 10, sniff: (b) => at(b, 0, 0xff, 0xd8, 0xff) },
  jpeg: { kind: "image", resource: "image", mime: "image/jpeg", maxMb: 10, sniff: (b) => at(b, 0, 0xff, 0xd8, 0xff) },
  png: { kind: "image", resource: "image", mime: "image/png", maxMb: 10, sniff: (b) => at(b, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) },
  gif: { kind: "image", resource: "image", mime: "image/gif", maxMb: 10, sniff: (b) => ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a") },
  webp: { kind: "image", resource: "image", mime: "image/webp", maxMb: 10, sniff: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP") },
  avif: { kind: "image", resource: "image", mime: "image/avif", maxMb: 10, sniff: (b) => ftyp(b, ["avif", "avis"]) },
  // Video — formats browsers can't play are shown from Cloudinary's MP4 copy
  mp4: video("video/mp4", ISO),
  m4v: video("video/x-m4v", ISO),
  webm: video("video/webm", EBML),
  mov: video("video/quicktime", QT, { play: "mp4" }),
  mkv: video("video/x-matroska", EBML, { play: "mp4" }),
  avi: video("video/x-msvideo", (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "AVI "), { play: "mp4" }),
  wmv: video("video/x-ms-wmv", ASF, { play: "mp4" }),
  flv: video("video/x-flv", (b) => ascii(b, 0, "FLV"), { play: "mp4" }),
  "3gp": video("video/3gpp", ISO, { play: "mp4" }),
  "3g2": video("video/3gpp2", ISO, { play: "mp4" }),
  mpeg: video("video/mpeg", MPEG_PS, { play: "mp4" }),
  mpg: video("video/mpeg", MPEG_PS, { play: "mp4" }),
  ts: video("video/mp2t", MPEG_TS, { play: "mp4" }),
  m2ts: video("video/mp2t", MPEG_TS, { play: "mp4" }),
  mts: video("video/mp2t", MPEG_TS, { play: "mp4" }),
  // Audio — formats browsers can't play are shown from Cloudinary's MP3 copy
  mp3: audio("audio/mpeg", MP3),
  wav: audio("audio/wav", (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE")),
  ogg: audio("audio/ogg", OGG),
  oga: audio("audio/ogg", OGG),
  opus: audio("audio/ogg", OGG),
  m4a: audio("audio/mp4", ISO),
  aac: audio("audio/aac", ADTS),
  flac: audio("audio/flac", (b) => ascii(b, 0, "fLaC")),
  aiff: audio("audio/aiff", AIFF, { play: "mp3" }),
  aif: audio("audio/aiff", AIFF, { play: "mp3" }),
  amr: audio("audio/amr", (b) => ascii(b, 0, "#!AMR"), { play: "mp3" }),
  wma: audio("audio/x-ms-wma", ASF, { play: "mp3", cloud: "wmv" }),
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
