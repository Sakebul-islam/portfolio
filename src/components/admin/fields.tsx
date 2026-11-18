"use client";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import toast from "react-hot-toast";
import { ImageUp, LoaderCircle, Save, Trash2, X } from "lucide-react";
import { discardUpload, getUploadSignature, type FormState } from "@/app/admin/actions";

export const inputCls =
  "w-full rounded-lg border border-line bg-ink px-3.5 py-2.5 text-sm outline-none transition placeholder:text-dim/70 focus:border-volt/60";

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium tracking-wide text-paper/80">{label}</span>
      {children}
      {hint && <span className="block text-xs text-dim">{hint}</span>}
    </label>
  );
}

export function Toggle({ name, defaultChecked, label }: { name: string; defaultChecked?: boolean; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm select-none">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="relative h-6 w-11 rounded-full border border-line bg-ink-3 transition peer-checked:border-volt peer-checked:bg-volt after:absolute after:top-0.5 after:left-0.5 after:size-[18px] after:rounded-full after:bg-paper after:transition peer-checked:after:translate-x-5 peer-checked:after:bg-ink" />
      {label}
    </label>
  );
}

/** Save button that shows a spinner while the Server Action runs. */
export function SaveButton({ label = "Save" }: { label?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-5 text-sm font-medium text-ink transition hover:brightness-95 disabled:opacity-60"
    >
      {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
      {pending ? "Saving…" : label}
    </button>
  );
}

/** Toasts the result of a useActionState action. */
export function useResultToast(state: FormState, savedFromQuery = false) {
  const shown = useRef(false);
  useEffect(() => {
    if (state?.error) toast.error(state.error);
    else if (state?.ok) toast.success("Saved");
  }, [state]);
  useEffect(() => {
    if (savedFromQuery && !shown.current) {
      shown.current = true;
      toast.success("Created");
    }
  }, [savedFromQuery]);
}

export function DeleteButton({ action, id, what }: { action: (f: FormData) => Promise<void>; id: string; what: string }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Delete this ${what}? This can't be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-500/30 px-4 text-sm text-red-400 transition hover:bg-red-500/10">
        <Trash2 className="size-4" /> Delete
      </button>
    </form>
  );
}

/** Cloudinary signed upload (or paste a URL). Writes the final URL into a hidden input. */
export function ImageField({
  name,
  label,
  defaultValue,
  folder,
  onChange,
}: {
  name: string;
  label: string;
  defaultValue?: string | null;
  folder: "blog" | "projects";
  onChange?: (url: string) => void;
}) {
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Uploads made in this editing session. If one gets replaced before saving, delete it
  // from Cloudinary right away (the server skips anything already saved on a post/project).
  const unsaved = useRef(new Set<string>());
  const replace = (next: string) => {
    if (url && unsaved.current.has(url) && url !== next) {
      unsaved.current.delete(url);
      discardUpload(url).catch(() => {});
    }
    setUrl(next);
    onChange?.(next);
  };

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file.");
    if (file.size > 10 * 1024 * 1024) return toast.error("Image must be under 10 MB.");
    setBusy(true);
    const t = toast.loading("Uploading image…");
    try {
      const sig = await getUploadSignature(folder);
      if ("error" in sig) throw new Error(sig.error);
      const body = new FormData();
      body.append("file", file);
      body.append("api_key", sig.apiKey);
      body.append("timestamp", String(sig.timestamp));
      body.append("folder", sig.folder);
      body.append("signature", sig.signature);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloud}/image/upload`, { method: "POST", body });
      const out = await res.json();
      if (!res.ok) throw new Error(out?.error?.message || "Upload failed");
      unsaved.current.add(out.secure_url);
      replace(out.secure_url);
      toast.success("Image uploaded", { id: t });
    } catch (err) {
      toast.error((err as Error).message, { id: t });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <span className="text-xs font-medium tracking-wide text-paper/80">{label}</span>
      <input type="hidden" name={name} value={url} />
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) upload(f);
        }}
        className="relative grid aspect-[16/9] place-items-center overflow-hidden rounded-xl border border-dashed border-line bg-ink"
      >
        {url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
            <button
              type="button"
              onClick={() => replace("")}
              aria-label="Remove image"
              className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg bg-ink/80 text-paper backdrop-blur hover:bg-ink"
            >
              <X className="size-4" />
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center gap-2 p-6 text-sm text-dim transition hover:text-paper"
          >
            {busy ? <LoaderCircle className="size-6 animate-spin text-volt" /> : <ImageUp className="size-6" />}
            {busy ? "Uploading…" : "Drop an image or click to upload"}
            <span className="text-xs text-dim/70">Saved to Cloudinary → portfolio/{folder}</span>
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      <input
        value={url}
        onChange={(e) => replace(e.target.value)}
        placeholder="…or paste an image URL"
        className={inputCls}
      />
    </div>
  );
}
