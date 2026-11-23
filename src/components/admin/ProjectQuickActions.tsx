"use client";
import { useActionState, useEffect, useTransition } from "react";
import toast from "react-hot-toast";
import { Eye, EyeOff, House, Loader2, Trash2 } from "lucide-react";
import { deleteProject, toggleProject } from "@/app/admin/actions";
import { confirmDialog } from "./confirm";

/** One-click "Hide / Show" and "Pin to home / Unpin" on a project in Admin → Projects. */
function QuickToggle({ id, field, on }: { id: string; field: "visible" | "featured"; on: boolean }) {
  const [state, action, pending] = useActionState(toggleProject, undefined);
  useEffect(() => {
    if (state?.error) toast.error(state.error, { duration: 7000 });
  }, [state]);

  const label = field === "visible" ? (on ? "Hide" : "Show") : on ? "Unpin from home" : "Pin to home";
  const Icon = pending ? Loader2 : field === "visible" ? (on ? EyeOff : Eye) : House;
  const active = field === "featured" && on;
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="field" value={field} />
      <button
        type="submit"
        disabled={pending}
        title={label}
        className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs whitespace-nowrap transition disabled:opacity-60 ${
          active ? "border-paper bg-paper text-ink hover:bg-paper/85" : "border-line text-dim hover:border-volt/40 hover:text-paper"
        }`}
      >
        <Icon aria-hidden className={`size-3.5 ${pending ? "animate-spin" : ""}`} />
        {label}
      </button>
    </form>
  );
}

/** Delete, after the admin's confirmation pop-up (deleteProject also removes the screenshot from Cloudinary). */
function QuickDelete({ id, title }: { id: string; title: string }) {
  const [pending, start] = useTransition();
  const ask = async () => {
    const ok = await confirmDialog({
      title: `Delete “${title}”?`,
      message: "The project and its screenshot are removed for good. This can't be undone.",
      confirmLabel: "Delete",
      tone: "danger",
      icon: "delete",
    });
    if (!ok) return;
    const form = new FormData();
    form.set("id", id);
    start(() => deleteProject(form));
  };
  return (
    <button
      type="button"
      onClick={ask}
      disabled={pending}
      title="Delete"
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-500/30 px-2.5 text-xs text-red-400 transition hover:bg-red-500/10 disabled:opacity-60"
    >
      {pending ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Trash2 aria-hidden className="size-3.5" />}
      Delete
    </button>
  );
}

export default function ProjectQuickActions({ id, title, visible, featured }: { id: string; title: string; visible: boolean; featured: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <QuickToggle id={id} field="visible" on={visible} />
      <QuickToggle id={id} field="featured" on={featured} />
      <QuickDelete id={id} title={title} />
    </div>
  );
}
