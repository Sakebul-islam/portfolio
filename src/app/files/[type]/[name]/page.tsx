import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink, FileText } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { resolveShare, shareInfo } from "@/lib/media";
import { getSetting } from "@/lib/settings";

type Props = { params: Promise<{ type: string; name: string }> };

/** Admin-shared files always look up the current file, so this route renders per request. */
export const instant = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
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

/** A text/CSV file's first 200 KB, shown as plain text (React escapes it). */
async function textPreview(code: string, name: string) {
  const src = await resolveShare(code, name, false);
  if (!src) return null;
  const res = await fetch(src, { cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.text()).slice(0, 200_000);
}

async function Viewer({ params }: Props) {
  const { type, name } = await params;
  const info = shareInfo(type, name);
  if (!info) notFound();
  const raw = `/files/${info.code}/${info.name}/raw`;

  let body: React.ReactNode;
  if (info.kind === "image") {
    const src = await resolveShare(info.code, info.name, false);
    const exists = src ? await fetch(src, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false) : false;
    if (!exists) notFound();
    // eslint-disable-next-line @next/next/no-img-element
    body = <img src={raw} alt={info.name} className="mx-auto max-h-[78vh] w-auto max-w-full rounded-xl border border-line object-contain" />;
  } else if (info.kind === "video" || info.kind === "audio") {
    const src = await resolveShare(info.code, info.name, false);
    if (!src) notFound();
    body =
      info.kind === "video" ? (
        <video src={src} controls playsInline preload="metadata" className="mx-auto max-h-[78vh] w-full rounded-xl border border-line bg-black" />
      ) : (
        <div className="mx-auto max-w-xl rounded-xl border border-line bg-ink-2 p-6">
          <p className="mb-4 truncate text-sm text-dim">{info.name}</p>
          <audio src={src} controls preload="metadata" className="w-full" />
        </div>
      );
  } else if (info.ext === "txt" || info.ext === "csv") {
    const text = await textPreview(info.code, info.name);
    if (text === null) notFound();
    body = <pre className="max-h-[78vh] overflow-auto rounded-xl border border-line bg-ink-2 p-5 font-mono text-sm leading-relaxed whitespace-pre-wrap text-paper/90">{text}</pre>;
  } else {
    body = (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl border border-line bg-ink-2 p-10 text-center">
        <FileText className="size-12 text-volt" />
        <p className="break-all font-medium">{info.name}</p>
        <p className="text-sm text-dim">{info.ext === "pdf" ? "PDF document" : `${info.ext.toUpperCase()} document`}</p>
        {info.ext === "pdf" && (
          <a href={raw} className="inline-flex h-11 items-center gap-2 rounded-lg bg-volt px-5 text-sm font-medium text-ink">
            <ExternalLink className="size-4" /> View PDF
          </a>
        )}
      </div>
    );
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
    <div className="min-h-svh bg-ink text-paper">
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
