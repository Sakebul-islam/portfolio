"use client";
import { useActionState, useState } from "react";
import { FileText } from "lucide-react";
import { saveProject } from "@/app/admin/actions";
import Markdown from "@/components/Markdown";
import { Field, ImageField, SaveButton, Toggle, inputCls, useResultToast } from "./fields";
import MarkdownEditor, { type EditorMode } from "./MarkdownEditor";

/** Starting structure for a case study: what hiring managers look for, in the order they read it. */
const CASE_STUDY_TEMPLATE = `## The problem

Who it's for, what was hard, and why it mattered.

## My role

What I owned, team size, timeline.

## Constraints

Deadlines, budget, legacy code, performance targets…

## Key decisions

### 1. <Decision>

What I chose, the alternatives, and why.

### 2. <Decision>

…

## Results

Numbers where possible: speed, sales, users, time saved.

## What I'd do differently

One or two honest lessons.
`;

export type ProjectInput = {
  id?: string;
  slug: string;
  title: string;
  tag: string;
  role: string;
  description: string;
  features: string[];
  learned: string[];
  stack: string[];
  imageUrl: string;
  liveUrl: string;
  clientUrl: string;
  serverUrl: string;
  previewUrl: string;
  caseStudy: string;
  sales: number;
  accent: string;
  sortOrder: number;
  visible: boolean;
  featured: boolean;
};

export default function ProjectEditor({ project, created }: { project: ProjectInput; created?: boolean }) {
  const [state, action] = useActionState(saveProject, undefined);
  useResultToast(state, created);
  const [caseStudy, setCaseStudy] = useState(project.caseStudy);
  const [mode, setMode] = useState<EditorMode>("write");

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
        <Field label="What I learned" hint="One per line. The first two also show on the project card; wrap a key phrase in **stars** to bold it.">
          <textarea name="learned" defaultValue={project.learned.join("\n")} rows={5} className={inputCls} />
        </Field>
        <Field label="Tech stack" hint="Comma-separated, e.g. React, Node, MongoDB">
          <input name="stack" defaultValue={project.stack.join(", ")} className={inputCls} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Live URL" hint="Where the project lives, e.g. the site or the ThemeForest item page.">
            <input name="liveUrl" type="url" defaultValue={project.liveUrl} className={inputCls} />
          </Field>
          <Field label="Live preview URL" hint="Optional demo link, shown as its own button.">
            <input name="previewUrl" type="url" defaultValue={project.previewUrl} className={inputCls} />
          </Field>
          <Field label="Client repo URL">
            <input name="clientUrl" type="url" defaultValue={project.clientUrl} className={inputCls} />
          </Field>
          <Field label="Server repo URL">
            <input name="serverUrl" type="url" defaultValue={project.serverUrl} className={inputCls} />
          </Field>
        </div>

        <div className="border-t border-line pt-5">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Case study</p>
              <p className="text-xs text-dim">
                Markdown. When filled in (and the project is shown), it gets its own page at /work/{project.slug || "<slug>"} and the cards link to it.
              </p>
            </div>
            {!caseStudy.trim() && (
              <button
                type="button"
                onClick={() => setCaseStudy(CASE_STUDY_TEMPLATE)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs text-dim transition hover:border-volt/40 hover:text-paper"
              >
                <FileText aria-hidden className="size-3.5" /> Use template
              </button>
            )}
          </div>
          <MarkdownEditor
            name="caseStudy"
            value={caseStudy}
            onChange={setCaseStudy}
            mode={mode}
            onModeChange={setMode}
            placeholder="## The problem — what was hard, for whom, and why it mattered…"
            preview={caseStudy.trim() ? <Markdown className="prose-lg">{caseStudy}</Markdown> : <p className="text-dim">Write the case study to see it here.</p>}
          />
        </div>
      </div>

      <aside className="space-y-5 xl:sticky xl:top-6 xl:self-start">
        <div className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
          <Toggle name="visible" defaultChecked={project.visible} label="Show on site" />
          <div>
            <Toggle name="featured" defaultChecked={project.featured} label="Pin to home page" />
            <p className="mt-1.5 text-xs text-dim">
              The home page shows 5 projects: pinned ones first (by “Order”), then the best sellers. Every visible project is on /work.
            </p>
          </div>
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
          <Field label="Sales" hint="ThemeForest sales. /work lists best sellers first; shown as a badge.">
            <input name="sales" type="number" min={0} defaultValue={project.sales} className={inputCls} />
          </Field>
        </div>
      </aside>
    </form>
  );
}
