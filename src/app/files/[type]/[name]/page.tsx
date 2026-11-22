import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import ImageViewer from "@/components/files/ImageViewer";
import MediaPlayer from "@/components/files/MediaPlayer";
import OfficeViewer from "@/components/files/OfficeViewer";
import PdfReader from "@/components/files/PdfReader";
import TextViewer from "@/components/files/TextViewer";
import VideoPlayer from "@/components/files/VideoPlayer";
import { playableShare, resolveShare, shareInfo } from "@/lib/media";
import { getSetting } from "@/lib/settings";

type Props = { params: Promise<{ type: string; name: string }> };

/** Admin-shared files always look up the current file, so this route renders per request. */
export const instant = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { type, name } = await params;
  const info = shareInfo(type, name);
  if (!info) return { title: "Not found", robots: { index: false } };
  const site = ((await getSetting("seo.siteUrl")) || "https://sakebul.com").replace(/\/$/, "");
  const raw = `${site}/files/${info.code}/${info.name}/raw`;
  return {
    title: info.name,
    robots: { index: false, follow: false },
    alternates: { canonical: `/files/${info.code}/${info.name}` },
    openGraph: { title: info.name, ...(info.kind === "image" ? { images: [{ url: raw }] } : {}) },
  };
}

const TEXT_LIMIT = 1_000_000;

/** A text/CSV file's first 1 MB, shown as text or a table (React escapes it). */
async function textPreview(code: string, name: string) {
  const src = await resolveShare(code, name, false);
  if (!src) return null;
  const res = await fetch(src, { cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return null;
  const text = await res.text();
  return { text: text.slice(0, TEXT_LIMIT), truncated: text.length > TEXT_LIMIT };
}

/** This request's own origin (the Office viewer fetches the file from it, so it must be public). */
async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "sakebul.com";
  const proto = h.get("x-forwarded-proto") || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${proto.split(",")[0]}://${host}`;
}

async function Viewer({ params }: Props) {
  await connection(); // always looks up the live file (signed links use the clock)
  const { type, name } = await params;
  const info = shareInfo(type, name);
  if (!info) notFound();
  const raw = `/files/${info.code}/${info.name}/raw`;

  let body: React.ReactNode;
  if (info.kind === "image") {
    const src = await resolveShare(info.code, info.name, false);
    const exists = src ? await fetch(src, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false) : false;
    if (!exists) notFound();
    body = <ImageViewer src={raw} alt={info.name} />;
  } else if (info.kind === "video" || info.kind === "audio") {
    // Formats browsers can't play (AVI, MKV, WMV, AIFF…) stream from Cloudinary's MP4/MP3 copy.
    const src = (await playableShare(info.code, info.name)) ?? (await resolveShare(info.code, info.name, false));
    if (!src) notFound();
    // Cloudinary makes a still frame of any video when its extension is swapped for .jpg.
    const poster = info.kind === "video" ? src.replace(/\.[a-z0-9]+$/i, ".jpg") : undefined;
    body = info.kind === "video" ? <VideoPlayer src={src} poster={poster} title={info.name} /> : <MediaPlayer src={src} kind="audio" title={info.name} />;
  } else if (info.ext === "txt" || info.ext === "csv") {
    const preview = await textPreview(info.code, info.name);
    if (!preview) notFound();
    body = <TextViewer text={preview.text} truncated={preview.truncated} csv={info.ext === "csv"} />;
  } else if (info.ext === "pdf") {
    body = <PdfReader src={raw} />;
  } else {
    body = <OfficeViewer fileUrl={`${await origin()}${raw}`} ext={info.ext} />;
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-lg font-medium" title={info.name}>
          {info.name}
        </h1>
        <a href={`${raw}?download=1`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm hover:border-volt/50 hover:text-volt">
          <Download className="size-4" /> Download
        </a>
      </div>
      {body}
    </>
  );
}

export default function FilePage(props: Props) {
  return (
    <div className="min-h-svh overflow-x-clip bg-ink text-paper">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5 text-sm text-dim hover:text-paper" aria-label="Sakebul Islam — home">
          <LogoMark className="size-8" /> sakebul.com
        </Link>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-16">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-2" />}>
          <Viewer {...props} />
        </Suspense>
      </main>
    </div>
  );
}
