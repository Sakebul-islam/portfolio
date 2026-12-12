"use client";
import { useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  FileVideo,
  LoaderCircle,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import Pager, { usePaged } from "@/components/admin/Pager";
import { confirmDialog } from "@/components/admin/confirm";
import { finishMediaUpload, prepareMediaUpload, removeMedia } from "@/app/admin/media-actions";
import { ACCEPT, MEDIA_RULES, checkFile, type MediaKind } from "@/lib/media-types";
import type { MediaItem } from "@/lib/media";

type Job = { key: string; name: string; progress: number; status: "checking" | "uploading" | "verifying" | "done" | "error"; error?: string };

const KINDS: { id: "all" | MediaKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "image", label: "Images" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Audio" },
  { id: "document", label: "Documents" },
];

const size = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

/** Small preview: Cloudinary thumbnails for images/video, an icon for audio and documents. */
function Preview({ item }: { item: MediaItem }) {
  if (item.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.url.replace("/upload/", "/upload/c_fill,w_480,h_270,q_auto,f_auto/")} alt="" loading="lazy" className="aspect-video w-full object-cover" />;
  }
  if (item.kind === "video") {
    const thumb = item.url.replace("/upload/", "/upload/so_1,c_fill,w_480,h_270,q_auto/").replace(/\.[a-z0-9]+$/i, ".jpg");
    return (
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumb} alt="" loading="lazy" className="aspect-video w-full object-cover" />
        <FileVideo className="absolute right-2 bottom-2 size-5 text-paper drop-shadow" />
      </div>
    );
  }
  const Icon = item.kind === "audio" ? FileAudio : FileText;
  return (
    <div className="grid aspect-video place-items-center bg-ink-3/60">
      <div className="flex flex-col items-center gap-2 text-dim">
        <Icon className="size-9" />
        <span className="rounded bg-ink px-2 py-0.5 text-xs uppercase">{item.format}</span>
      </div>
    </div>
  );
}

export default function MediaLibrary({ initial, ready, error }: { initial: MediaItem[]; ready: boolean; error: string }) {
  // The list = the server's listing + files added in this visit − files deleted in this visit. Keeping the
  // visit's changes separately means a data refresh racing Cloudinary's listing can never hide a new upload
  // or bring back a deleted file.
  const [added, setAdded] = useState<MediaItem[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const items = useMemo(() => {
    const fresh = initial.filter((i) => !removed.has(i.id));
    const ids = new Set(fresh.map((i) => i.id));
    return [...added.filter((i) => !ids.has(i.id) && !removed.has(i.id)), ...fresh];
  }, [initial, added, removed]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [kind, setKind] = useState<"all" | MediaKind>("all");
  const [query, setQuery] = useState("");
  const [drag, setDrag] = useState(false);
  const [copied, setCopied] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => (kind === "all" || i.kind === kind) && (!q || i.name.includes(q)));
  }, [items, kind, query]);
  const paged = usePaged(shown, 12, `${kind}|${query}`);

  const update = (key: string, patch: Partial<Job>) => setJobs((js) => js.map((j) => (j.key === key ? { ...j, ...patch } : j)));

  async function uploadOne(file: File) {
    const key = `${file.name}-${file.size}-${Math.random()}`;
    setJobs((js) => [{ key, name: file.name, progress: 0, status: "checking" }, ...js]);
    try {
      // 1) Check the real content in the browser first (fast feedback; the server checks again).
      const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
      const local = checkFile(file.name, file.size, head);
      if (!local.ok) throw new Error(local.error);
      // 2) Signed upload parameters from the server.
      const prep = await prepareMediaUpload(file.name, file.size, toB64(head));
      if ("error" in prep) throw new Error(prep.error);
      // 3) Upload straight to Cloudinary with progress.
      update(key, { status: "uploading" });
      const out = await new Promise<{ public_id: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", prep.uploadUrl);
        xhr.upload.onprogress = (e) => e.lengthComputable && update(key, { progress: Math.round((e.loaded / e.total) * 100) });
        xhr.onload = () => {
          const body = (() => {
            try {
              return JSON.parse(xhr.responseText);
            } catch {
              return {};
            }
          })();
          if (xhr.status >= 200 && xhr.status < 300 && body.public_id) resolve(body);
          else reject(new Error(body?.error?.message || `Upload failed (HTTP ${xhr.status}).`));
        };
        xhr.onerror = () => reject(new Error("Network error during upload."));
        const form = new FormData();
        form.append("file", file);
        for (const [k, v] of Object.entries(prep.fields)) form.append(k, v);
        xhr.send(form);
      });
      // 4) Server re-checks what was stored (deletes it if it doesn't pass).
      update(key, { status: "verifying", progress: 100 });
      const done = await finishMediaUpload(prep.resource, out.public_id);
      if ("error" in done) throw new Error(done.error);
      setAdded((list) => [done.item, ...list.filter((i) => i.id !== done.item.id)]);
      update(key, { status: "done" });
      setTimeout(() => setJobs((js) => js.filter((j) => j.key !== key)), 2500);
    } catch (err) {
      update(key, { status: "error", error: (err as Error).message });
    }
  }

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    // A few at a time keeps the browser responsive on big videos.
    const files = [...list];
    let next = 0;
    const worker = async () => {
      while (next < files.length) await uploadOne(files[next++]);
    };
    void Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      toast.success(`${what} copied`);
      setTimeout(() => setCopied((c) => (c === text ? "" : c)), 2000);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  }

  async function remove(item: MediaItem) {
    const ok = await confirmDialog({
      title: "Delete this file?",
      message: (
        <>
          <span className="font-mono text-paper">{item.name}</span> will be deleted from Cloudinary. Anyone with its link will get a “not found”.
        </>
      ),
      tone: "danger",
    });
    if (!ok) return;
    const r = await removeMedia(item.resource, item.id);
    if ("error" in r) return void toast.error(r.error);
    setRemoved((set) => new Set(set).add(item.id));
    toast.success("File deleted");
  }

  const types = (k: MediaKind) => Object.entries(MEDIA_RULES).filter(([, r]) => r.kind === k).map(([e]) => e.toUpperCase());

  return (
    <div className="space-y-6 pb-24">
      {/* Upload */}
      <section className="rounded-xl border border-line bg-ink-2 p-5 sm:p-6">
        <button
          type="button"
          disabled={!ready}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            if (ready) addFiles(e.dataTransfer.files);
          }}
          className={`flex w-full flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center transition disabled:opacity-50 ${
            drag ? "border-paper/30 bg-ink-3" : "border-line hover:border-paper/30"
          }`}
        >
          <CloudUpload className="size-8 text-dim" />
          <span className="text-sm font-medium">{ready ? "Drop files here or click to upload" : "Add your Cloudinary keys in Settings > Media first"}</span>
          <span className="max-w-2xl text-xs leading-relaxed text-dim">
            Images ({types("image").join(", ")}) and documents ({types("document").join(", ")}) up to 10 MB · video ({types("video").join(", ")}) and audio (
            {types("audio").join(", ")}) up to 100 MB.
          </span>
        </button>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
        <p className="mt-3 flex gap-2 text-xs leading-relaxed text-dim">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-ok" />
          Files are checked by their content, not their name. Programs, scripts, web pages, SVG and archives are refused.
        </p>

        {jobs.length > 0 && (
          <ul className="mt-4 space-y-2">
            {jobs.map((j) => (
              <li key={j.key} className="rounded-lg border border-line bg-ink/40 px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  {j.status === "done" ? (
                    <Check className="size-4 shrink-0 text-ok" />
                  ) : j.status === "error" ? (
                    <X className="size-4 shrink-0 text-red-300" />
                  ) : (
                    <LoaderCircle className="size-4 shrink-0 animate-spin text-dim" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{j.name}</span>
                  <span className="shrink-0 text-xs text-dim">
                    {j.status === "checking" ? "checking…" : j.status === "uploading" ? `${j.progress}%` : j.status === "verifying" ? "verifying…" : j.status === "done" ? "uploaded" : ""}
                  </span>
                  {j.status === "error" && (
                    <button type="button" aria-label="Dismiss" onClick={() => setJobs((js) => js.filter((x) => x.key !== j.key))} className="text-dim hover:text-paper">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                {j.status === "uploading" && (
                  <div className="mt-2 h-1 overflow-hidden rounded bg-ink-3">
                    <div className="h-full bg-paper transition-[width]" style={{ width: `${j.progress}%` }} />
                  </div>
                )}
                {j.error && <p className="mt-1 text-xs text-red-300">{j.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Library */}
      <section className="rounded-xl border border-line bg-ink-2 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          {KINDS.map((k) => {
            const n = k.id === "all" ? items.length : items.filter((i) => i.kind === k.id).length;
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => setKind(k.id)}
                className={`h-9 rounded-lg border px-3 text-sm transition ${kind === k.id ? "border-line bg-ink-3 text-paper" : "border-line text-dim hover:text-paper"}`}
              >
                {k.label} <span className="text-xs tabular-nums">{n}</span>
              </button>
            );
          })}
          <label className="relative ml-auto min-w-48 flex-1 sm:max-w-xs">
            <span className="sr-only">Search files</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-dim" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name"
              className="h-9 w-full rounded-lg border border-line bg-ink pr-3 pl-8 text-sm outline-none focus:border-paper/40"
            />
          </label>
        </div>

        {error && <p className="mt-4 rounded-lg border border-red-400/30 bg-red-400/5 p-3 text-sm text-red-200">Couldn&apos;t load the library: {error}</p>}

        {shown.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line p-8 text-center text-sm text-dim">
            {items.length ? "No files match." : "No files yet. Upload one above."}
          </p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {paged.rows.map((item) => (
              <li key={item.id} className="overflow-hidden rounded-xl border border-line bg-ink/40">
                <a href={item.share} target="_blank" rel="noopener" className="block" aria-label={`Open ${item.name}`}>
                  <Preview item={item} />
                </a>
                <div className="space-y-3 p-3">
                  <div>
                    <p className="truncate text-sm font-medium" title={item.name}>
                      {item.name}
                    </p>
                    <p className="text-xs text-dim">
                      {item.format.toUpperCase()} · {size(item.bytes)}
                      {item.width && item.height ? ` · ${item.width}×${item.height}` : ""} · {day(item.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg border border-line bg-ink px-2 py-1.5">
                    <input readOnly value={item.share} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" className="min-w-0 flex-1 bg-transparent text-[11px] text-dim tabular-nums outline-none" />
                    <button type="button" onClick={() => copy(item.share, "Share link")} aria-label="Copy share link" className="shrink-0 rounded p-1 text-dim hover:text-paper">
                      {copied === item.share ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <button type="button" onClick={() => copy(item.download, "Download link")} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-dim hover:bg-ink-3 hover:text-paper">
                      <Download className="size-3.5" /> Copy download link
                    </button>
                    <a href={item.share} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-dim hover:bg-ink-3 hover:text-paper">
                      <ExternalLink className="size-3.5" /> Open
                    </a>
                    <button type="button" onClick={() => remove(item)} className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-dim hover:bg-ink-3 hover:text-red-300">
                      <Trash2 className="size-3.5" /> Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pager {...paged.pager} label="Library pages" className="mt-5" />
      </section>
    </div>
  );
}
