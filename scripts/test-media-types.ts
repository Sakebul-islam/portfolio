/**
 * End-to-end check of every file type the Media library accepts — run:  npm run test:media
 *
 * For realistic samples of each type (made with ffmpeg / Python, incl. tricky ones: audio-only video
 * containers, phone voice notes, M4A with cover art, renamed/fake files) it runs the site's own code:
 *   1. content check (checkFile)            → accepted / refused as expected?
 *   2. signed upload with the site's params → stored by Cloudinary?
 *   3. how the stored file is listed         → right Media tab (image/video/audio/document) and share name?
 *   4. share link parsing (shareInfo)        → viewer gets the same kind?
 *   5. delivery                              → the file (or its browser-playable copy / poster) loads?
 * Every uploaded test file is deleted afterwards. Needs ffmpeg + Python on PATH and Cloudinary keys in
 * .env.local (CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET). Never prints secrets.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MEDIA_RULES, checkFile, type MediaKind } from "../src/lib/media-types";
import { AUDIO_TAG, MEDIA_FOLDER, TYPE_CODE, cloudPath, isCoverArtOnly, playPath, shareExt, shareInfo, uploadParams } from "../src/lib/media-share";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^["']|["']$/g, "")]),
);
const cloud = env.CLOUDINARY_CLOUD_NAME;
const apiKey = env.CLOUDINARY_API_KEY;
const secret = env.CLOUDINARY_API_SECRET;
if (!cloud || !apiKey || !secret) throw new Error("Cloudinary keys missing in .env.local");
const sign = (p: Record<string, string | number>) =>
  createHash("sha1").update(Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("&") + secret).digest("hex");
const auth = `Basic ${Buffer.from(`${apiKey}:${secret}`).toString("base64")}`;

const dir = mkdtempSync(join(tmpdir(), "media-types-"));
const run = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { cwd: dir, encoding: "utf8", timeout: 120_000 });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${(r.stderr || "").split("\n").slice(-3).join(" ")}`);
};
const ff = (...args: string[]) => run("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", ...args]);
const V = ["-f", "lavfi", "-i", "testsrc2=size=320x240:rate=15", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "3"];
const VONLY = ["-f", "lavfi", "-i", "testsrc2=size=320x240:rate=15", "-t", "3"];
// Durations are set on the generators themselves, so extra inputs (cover art) can't make a stream endless.
const A = ["-f", "lavfi", "-i", "sine=frequency=440:duration=3"];
const H264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p"];

type Case = { file: string; upload: string; expect: MediaKind | "refused"; make: () => void; note?: string };
const cases: Case[] = [
  // Images
  { file: "photo.jpg", upload: "Photo.jpg", expect: "image", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=640x480", "-frames:v", "1", "photo.jpg") },
  { file: "photo.jpeg", upload: "Photo.JPEG", expect: "image", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=640x480", "-frames:v", "1", "-f", "mjpeg", "photo.jpeg") },
  { file: "shot.png", upload: "Screenshot 2026.png", expect: "image", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=640x480", "-frames:v", "1", "shot.png") },
  { file: "anim.gif", upload: "anim.gif", expect: "image", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=160x120:rate=5", "-t", "2", "anim.gif") },
  { file: "pic.webp", upload: "pic.webp", expect: "image", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=640x480", "-frames:v", "1", "-c:v", "libwebp", "pic.webp") },
  { file: "pic.avif", upload: "pic.avif", expect: "image", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=640x480", "-frames:v", "1", "-c:v", "libaom-av1", "-still-picture", "1", "pic.avif") },
  { file: "fake-jpg.png", upload: "fake.jpg", expect: "refused", note: "PNG renamed .jpg", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=64x64", "-frames:v", "1", "fake-jpg.png") },
  // Video (with sound)
  { file: "v.mp4", upload: "clip.mp4", expect: "video", make: () => ff(...V, ...H264, "-c:a", "aac", "v.mp4") },
  { file: "v.m4v", upload: "clip.m4v", expect: "video", make: () => ff(...V, ...H264, "-c:a", "aac", "-f", "mp4", "v.m4v") },
  { file: "v.mov", upload: "IMG_0001.MOV", expect: "video", make: () => ff(...V, ...H264, "-c:a", "aac", "v.mov") },
  { file: "v.webm", upload: "clip.webm", expect: "video", make: () => ff(...V, "-c:v", "libvpx", "-c:a", "libvorbis", "v.webm") },
  { file: "v.mkv", upload: "movie.mkv", expect: "video", make: () => ff(...V, ...H264, "-c:a", "aac", "v.mkv") },
  { file: "v.avi", upload: "old.avi", expect: "video", make: () => ff(...V, "-c:v", "mpeg4", "-c:a", "libmp3lame", "v.avi") },
  { file: "v.wmv", upload: "win.wmv", expect: "video", make: () => ff(...V, "-c:v", "wmv2", "-c:a", "wmav2", "v.wmv") },
  { file: "v.flv", upload: "flash.flv", expect: "video", make: () => ff(...V, "-c:v", "flv", "-c:a", "libmp3lame", "-ar", "44100", "v.flv") },
  { file: "v.3gp", upload: "phone.3gp", expect: "video", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=176x144:rate=15", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=8000", "-t", "3", ...H264, "-c:a", "libopencore_amrnb", "-ar", "8000", "-ac", "1", "v.3gp") },
  { file: "v.3g2", upload: "phone.3g2", expect: "video", make: () => ff("-f", "lavfi", "-i", "testsrc2=size=176x144:rate=15", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "3", ...H264, "-c:a", "aac", "-f", "3g2", "v.3g2") },
  { file: "v.mpeg", upload: "dvd.mpeg", expect: "video", make: () => ff(...V, "-c:v", "mpeg2video", "-c:a", "mp2", "-f", "mpeg", "v.mpeg") },
  { file: "v.mpg", upload: "dvd.mpg", expect: "video", make: () => ff(...V, "-r", "25", "-c:v", "mpeg1video", "-c:a", "mp2", "-f", "mpeg", "v.mpg") },
  { file: "v.ts", upload: "stream.ts", expect: "video", make: () => ff(...V, ...H264, "-c:a", "aac", "v.ts") },
  { file: "v.m2ts", upload: "camcorder.m2ts", expect: "video", make: () => ff(...V, ...H264, "-c:a", "aac", "-mpegts_m2ts_mode", "1", "-f", "mpegts", "v.m2ts") },
  { file: "v.mts", upload: "00001.MTS", expect: "video", make: () => ff(...V, ...H264, "-c:a", "aac", "-mpegts_m2ts_mode", "1", "-f", "mpegts", "v.mts") },
  { file: "silent.mp4", upload: "screen-recording.mp4", expect: "video", note: "no sound track", make: () => ff(...VONLY, ...H264, "silent.mp4") },
  // Audio
  { file: "a.mp3", upload: "song.mp3", expect: "audio", make: () => ff(...A, "-c:a", "libmp3lame", "a.mp3") },
  { file: "a-noid3.mp3", upload: "raw.mp3", expect: "audio", note: "no ID3 tag", make: () => ff(...A, "-c:a", "libmp3lame", "-write_xing", "0", "-id3v2_version", "0", "a-noid3.mp3") },
  { file: "a.wav", upload: "take1.wav", expect: "audio", make: () => ff(...A, "a.wav") },
  { file: "a.ogg", upload: "a.ogg", expect: "audio", make: () => ff(...A, "-c:a", "libvorbis", "a.ogg") },
  { file: "a.oga", upload: "a.oga", expect: "audio", make: () => ff(...A, "-c:a", "libvorbis", "-f", "ogg", "a.oga") },
  { file: "a.opus", upload: "voice.opus", expect: "audio", make: () => ff(...A, "-c:a", "libopus", "a.opus") },
  { file: "a.aac", upload: "a.aac", expect: "audio", make: () => ff(...A, "-c:a", "aac", "-f", "adts", "a.aac") },
  { file: "a.flac", upload: "lossless.flac", expect: "audio", make: () => ff(...A, "a.flac") },
  { file: "a.aiff", upload: "studio.aiff", expect: "audio", make: () => ff(...A, "a.aiff") },
  { file: "a.aif", upload: "studio.aif", expect: "audio", make: () => ff(...A, "-f", "aiff", "a.aif") },
  { file: "a.amr", upload: "call.amr", expect: "audio", make: () => ff(...A, "-ar", "8000", "-ac", "1", "-c:a", "libopencore_amrnb", "a.amr") },
  { file: "a.wma", upload: "old.wma", expect: "audio", make: () => ff(...A, "-c:a", "wmav2", "a.wma") },
  // M4A as different apps write it (Cloudinary reports some as "mp4")
  { file: "rec-ipod.m4a", upload: "Recording.m4a", expect: "audio", note: "iTunes/ipod brand", make: () => ff(...A, "-c:a", "aac", "-f", "ipod", "rec-ipod.m4a") },
  { file: "rec-isom.m4a", upload: "Recording.m4a", expect: "audio", note: "isom brand (Windows recorder)", make: () => ff(...A, "-c:a", "aac", "-f", "mp4", "rec-isom.m4a") },
  { file: "rec-mp42.m4a", upload: "Recording.m4a", expect: "audio", note: "mp42 brand (phones)", make: () => ff(...A, "-c:a", "aac", "-f", "mp4", "-brand", "mp42", "rec-mp42.m4a") },
  { file: "rec-art.m4a", upload: "Song with cover.m4a", expect: "audio", note: "with cover art", make: () => { ff("-f", "lavfi", "-i", "testsrc2=size=300x300", "-frames:v", "1", "cover.png"); ff(...A, "-i", "cover.png", "-map", "0:a", "-map", "1:v", "-c:a", "aac", "-c:v", "png", "-disposition:v", "attached_pic", "-f", "mp4", "rec-art.m4a"); } },
  { file: "art.mp3", upload: "Song with cover.mp3", expect: "audio", note: "with cover art", make: () => { ff("-f", "lavfi", "-i", "testsrc2=size=300x300", "-frames:v", "1", "cover2.jpg"); ff(...A, "-i", "cover2.jpg", "-map", "0:a", "-map", "1:v", "-c:a", "libmp3lame", "-c:v", "mjpeg", "-id3v2_version", "3", "-disposition:v", "attached_pic", "art.mp3"); } },
  // Audio-only files in video containers (voice notes, exported tracks)
  { file: "voice.3gp", upload: "Voice 001.3gp", expect: "audio", note: "Android voice note (AMR in 3GP)", make: () => ff("-f", "lavfi", "-i", "sine=frequency=440:sample_rate=8000", "-t", "3", "-c:a", "libopencore_amrnb", "-ar", "8000", "-ac", "1", "voice.3gp") },
  { file: "audio-only.mp4", upload: "podcast.mp4", expect: "audio", note: "MP4 with only sound", make: () => ff(...A, "-c:a", "aac", "audio-only.mp4") },
  { file: "audio-only.mov", upload: "memo.mov", expect: "audio", note: "MOV with only sound", make: () => ff(...A, "-c:a", "aac", "audio-only.mov") },
  { file: "audio-only.webm", upload: "voice.webm", expect: "audio", note: "browser recording (Opus in WebM)", make: () => ff(...A, "-c:a", "libopus", "audio-only.webm") },
  { file: "audio-only.mkv", upload: "track.mkv", expect: "audio", note: "MKV with only sound", make: () => ff(...A, "-c:a", "aac", "audio-only.mkv") },
  // Fakes — must be refused
  { file: "fake.mp4", upload: "virus.mp4", expect: "refused", note: "Windows program renamed .mp4", make: () => writeFileSync(join(dir, "fake.mp4"), Buffer.concat([Buffer.from("MZ\x90\x00\x03\x00\x00\x00", "latin1"), randomBytes(2000)])) },
  { file: "fake.mp3", upload: "song.mp3", expect: "refused", note: "shell script renamed .mp3", make: () => writeFileSync(join(dir, "fake.mp3"), "#!/bin/sh\nrm -rf ~\n") },
  { file: "fake.pdf", upload: "invoice.pdf", expect: "refused", note: "HTML renamed .pdf", make: () => writeFileSync(join(dir, "fake.pdf"), "<html><script>alert(1)</script></html>") },
  { file: "fake.txt", upload: "notes.txt", expect: "refused", note: "script in a .txt", make: () => writeFileSync(join(dir, "fake.txt"), "<script>alert(1)</script>") },
  // Documents
  { file: "doc.pdf", upload: "My Report (final).pdf", expect: "document", make: () => writeFileSync(join(dir, "doc.pdf"), minimalPdf()) },
  { file: "doc.docx", upload: "Letter.docx", expect: "document", make: () => ooxml("doc.docx", "word") },
  { file: "doc.xlsx", upload: "Budget.xlsx", expect: "document", make: () => ooxml("doc.xlsx", "xl") },
  { file: "doc.pptx", upload: "Deck.pptx", expect: "document", make: () => ooxml("doc.pptx", "ppt") },
  { file: "notes.txt", upload: "notes.txt", expect: "document", make: () => writeFileSync(join(dir, "notes.txt"), "Hello – ünïcode ✓\nLine 2\n") },
  { file: "data.csv", upload: "data.csv", expect: "document", make: () => writeFileSync(join(dir, "data.csv"), 'name,city\n"Doe, Jane",Dhaka\n') },
];

function minimalPdf() {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>"];
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  return out + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
}
function ooxml(file: string, folder: string) {
  const main = { word: "word/document.xml", xl: "xl/workbook.xml", ppt: "ppt/presentation.xml" }[folder]!;
  const py = `import zipfile\nz=zipfile.ZipFile(${JSON.stringify(file)},'w')\nz.writestr('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')\nz.writestr('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>')\nz.writestr(${JSON.stringify(main)},'<?xml version="1.0"?><x/>')\nz.close()`;
  run("python", ["-c", py]);
}

type Row = { c: Case; ok: boolean; detail: string };
const rows: Row[] = [];
const uploaded: { resource: string; id: string }[] = [];

async function check(c: Case): Promise<Row> {
  const path = join(dir, c.file);
  const bytes = readFileSync(path);
  const res = checkFile(c.upload, statSync(path).size, new Uint8Array(bytes.subarray(0, 4096)));
  if (c.expect === "refused") return { c, ok: !res.ok, detail: res.ok ? `ACCEPTED as .${res.ext} — should be refused` : "refused ✓" };
  if (!res.ok) return { c, ok: false, detail: `refused: ${res.error}` };

  // Upload exactly like the site (name chosen by the server-side helper, then signed).
  const tag = randomBytes(6).toString("hex").slice(0, 8);
  const params = uploadParams(c.upload, res.ext, res.rule, tag, Math.round(Date.now() / 1000));
  const fd = new FormData();
  for (const [k, v] of Object.entries(params)) fd.append(k, String(v));
  fd.append("api_key", apiKey);
  fd.append("signature", sign(params));
  fd.append("file", new Blob([bytes]), c.upload);
  const up = (await (await fetch(`https://api.cloudinary.com/v1_1/${cloud}/${res.rule.resource}/upload`, { method: "POST", body: fd, signal: AbortSignal.timeout(120_000) })).json()) as {
    public_id?: string;
    format?: string;
    width?: number;
    asset_folder?: string;
    error?: { message: string };
  };
  if (!up.public_id) return { c, ok: false, detail: `Cloudinary refused: ${up.error?.message}` };
  uploaded.push({ resource: res.rule.resource, id: up.public_id });

  // verifyUpload: re-read it (with media metadata for video) and tag cover-art-only "video" as audio.
  const admin = `https://api.cloudinary.com/v1_1/${cloud}/resources/${res.rule.resource}/upload/${up.public_id}`;
  const meta = (await (
    await fetch(`${admin}${res.rule.resource === "video" ? "?media_metadata=true" : ""}`, { headers: { Authorization: auth }, signal: AbortSignal.timeout(30_000) })
  ).json()) as { asset_folder?: string; has_video?: boolean; has_audio?: boolean; codec?: string };
  if (res.rule.resource === "video" && isCoverArtOnly(meta)) {
    await fetch(admin, { method: "POST", headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tags: AUDIO_TAG }) });
  }
  // listMedia: how the Media page lists it (list API with tags, like the site).
  const listed = (await (
    await fetch(`https://api.cloudinary.com/v1_1/${cloud}/resources/${res.rule.resource}/upload?prefix=${encodeURIComponent(up.public_id)}&tags=true&max_results=1`, {
      headers: { Authorization: auth },
      signal: AbortSignal.timeout(30_000),
    })
  ).json()) as { resources?: { public_id: string; format?: string; width?: number; tags?: string[] }[] };
  const row = listed.resources?.find((x) => x.public_id === up.public_id);
  if (!row) return { c, ok: false, detail: "not in the Media listing" };
  const tail = up.public_id.slice(MEDIA_FOLDER.length + 1);
  const ext = shareExt(res.rule.resource, row.format, row.width, tail, row.tags);
  const rule = MEDIA_RULES[ext];
  if (!rule) return { c, ok: false, detail: `stored as "${row.format}" — not a known type, the site would reject it` };
  const name = res.rule.resource === "raw" ? tail : `${tail}.${ext}`;
  const problems: string[] = [];
  if (meta.asset_folder !== MEDIA_FOLDER) problems.push(`folder "${meta.asset_folder}"`);
  if (rule.kind !== c.expect) problems.push(`listed under ${rule.kind.toUpperCase()} tab`);
  const info = shareInfo(TYPE_CODE[res.rule.resource], name);
  if (!info) problems.push("share link invalid");
  else if (info.kind !== c.expect) problems.push(`viewer shows ${info.kind}`);

  // Delivery: the file (documents may be blocked for public delivery → the site uses signed links),
  // the browser-playable copy, and the poster frame for video.
  const base = `https://res.cloudinary.com/${cloud}/${res.rule.resource}/upload/`;
  const urls: [string, string][] = [];
  if (info) {
    urls.push(["file", base + cloudPath(info)]);
    const pp = playPath(info);
    if (pp) urls.push([`playable .${info.play}`, `https://res.cloudinary.com/${cloud}/video/upload/${pp}`]);
    if (info.kind === "video") urls.push(["poster", base + cloudPath(info).replace(/\.[a-z0-9]+$/, ".jpg")]);
  }
  const served: string[] = [];
  for (const [what, u] of urls) {
    let r = await fetch(u, { method: "HEAD", signal: AbortSignal.timeout(60_000) });
    for (let i = 0; i < 6 && r.status === 423; i++) {
      await new Promise((s) => setTimeout(s, 2500)); // still being made (eager / on-the-fly)
      r = await fetch(u, { method: "HEAD", signal: AbortSignal.timeout(60_000) });
    }
    const type = (r.headers.get("content-type") || "").split(";")[0];
    if (r.ok) served.push(`${what} ${type}`);
    else if (what === "file" && res.rule.resource === "raw" && r.status === 401) served.push("file (signed link)");
    else problems.push(`${what} HTTP ${r.status}`);
  }
  console.error(`  checked ${c.upload}`);
  return { c, ok: problems.length === 0, detail: `${rule.kind} · .${ext} · ${served.join(", ")}${problems.length ? ` · PROBLEM: ${problems.join("; ")}` : ""}` };
}

async function main() {
  try {
    for (const c of cases) c.make();
    // A few at a time keeps Cloudinary happy.
    for (let i = 0; i < cases.length; i += 6) rows.push(...(await Promise.all(cases.slice(i, i + 6).map((c) => check(c).catch((e) => ({ c, ok: false, detail: String(e) }))))));
  } finally {
    for (const resource of ["image", "video", "raw"]) {
      const ids = uploaded.filter((u) => u.resource === resource).map((u) => u.id);
      for (let i = 0; i < ids.length; i += 50) {
        const qs = new URLSearchParams({ invalidate: "true" });
        ids.slice(i, i + 50).forEach((id) => qs.append("public_ids[]", id));
        await fetch(`https://api.cloudinary.com/v1_1/${cloud}/resources/${resource}/upload?${qs}`, { method: "DELETE", headers: { Authorization: auth } });
      }
    }
    rmSync(dir, { recursive: true, force: true });
  }

  for (const r of rows) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.c.upload.padEnd(22)} ${(r.c.note ?? "").padEnd(34)} ${r.detail}`);
  const failed = rows.filter((r) => !r.ok).length;
  console.log(`\n${rows.length - failed}/${rows.length} passed · ${uploaded.length} test uploads deleted`);
  process.exit(failed ? 1 : 0);
}

void main();
