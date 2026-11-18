"use client";
import { useActionState } from "react";
import { saveProject } from "@/app/admin/actions";
import { Field, ImageField, SaveButton, Toggle, inputCls, useResultToast } from "./fields";

export type ProjectInput = {
  id?: string;
  slug: string;
  title: string;
  tag: string;
  role: string;
  description: string;
  features: string[];
  stack: string[];
  imageUrl: string;
  liveUrl: string;
  clientUrl: string;
  serverUrl: string;
  accent: string;
  sortOrder: number;
  visible: boolean;
};

export default function ProjectEditor({ project, created }: { project: ProjectInput; created?: boolean }) {
  const [state, action] = useActionState(saveProject, undefined);
  useResultToast(state, created);

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[1fr_340px]">
      {project.id && <input type="hidden" name="id" value={project.id} />}
      <div className="space-y-5 rounded-xl border border-line bg-ink-2 p-5 sm:p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Title *">
            <input name="title" defaultValue={project.title} required className={inputCls} />
          </Field>
          <Field label="Slug" hint="Leave empty to generate from the title.">
            <input name="slug" defaultValue={project.slug} className={`${inputCls} font-mono`} />
          </Field>
          <Field label="Tagline" hint="e.g. Online learning platform">
            <input name="tag" defaultValue={project.tag} className={inputCls} />
          </Field>
          <Field label="Role" hint="e.g. Full-stack · MERN">
            <input name="role" defaultValue={project.role} className={inputCls} />
          </Field>
        </div>
        <Field label="Description">
          <textarea name="description" defaultValue={project.description} rows={3} className={inputCls} />
        </Field>
        <Field label="Key features" hint="One per line.">
          <textarea name="features" defaultValue={project.features.join("\n")} rows={5} className={inputCls} />
        </Field>
        <Field label="Tech stack" hint="Comma-separated, e.g. React, Node, MongoDB">
          <input name="stack" defaultValue={project.stack.join(", ")} className={inputCls} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Live URL">
            <input name="liveUrl" type="url" defaultValue={project.liveUrl} className={inputCls} />
          </Field>
          <Field label="Client repo URL">
            <input name="clientUrl" type="url" defaultValue={project.clientUrl} className={inputCls} />
          </Field>
          <Field label="Server repo URL">
            <input name="serverUrl" type="url" defaultValue={project.serverUrl} className={inputCls} />
          </Field>
        </div>
      </div>

      <aside className="space-y-5 xl:sticky xl:top-6 xl:self-start">
        <div className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
          <Toggle name="visible" defaultChecked={project.visible} label="Show on site" />
          <SaveButton label={project.id ? "Save changes" : "Create project"} />
        </div>
        <div className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
          <ImageField name="imageUrl" label="Screenshot" defaultValue={project.imageUrl} folder="projects" />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Accent colour">
              <input name="accent" type="color" defaultValue={project.accent} className="h-10 w-full cursor-pointer rounded-lg border border-line bg-ink p-1" />
            </Field>
            <Field label="Order" hint="Lower shows first.">
              <input name="sortOrder" type="number" defaultValue={project.sortOrder} className={inputCls} />
            </Field>
          </div>
        </div>
      </aside>
    </form>
  );
}
