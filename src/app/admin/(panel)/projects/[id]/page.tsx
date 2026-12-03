import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import RequestTime from "@/components/admin/RequestTime";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isUuid } from "@/lib/ids";
import { requireAdmin } from "@/lib/auth";
import { deleteProject } from "@/app/admin/actions";
import ProjectEditor, { type ProjectInput } from "@/components/admin/ProjectEditor";
import { DeleteButton } from "@/components/admin/fields";
import { NoDb, PageHead } from "@/components/admin/PageHead";

const blank: ProjectInput = {
  slug: "",
  title: "",
  tag: "",
  role: "",
  description: "",
  features: [],
  learned: [],
  stack: [],
  imageUrl: "",
  liveUrl: "",
  clientUrl: "",
  serverUrl: "",
  previewUrl: "",
  caseStudy: "",
  sales: 0,
  accent: "#d4ff3f",
  sortOrder: 0,
  visible: true,
  featured: false,
};

async function EditProject({ params, searchParams }: PageProps<"/admin/projects/[id]">) {
  await requireAdmin(); // full session check — this data never loads for anyone else
  await connection(); // admin is always live data (request-time)
  const { id } = await params;
  const { saved } = await searchParams;
  if (!db) return (<><PageHead title="Project" back="/admin/projects" /><NoDb /></>);

  let project = blank;
  if (id !== "new") {
    if (!isUuid(id)) notFound();
    const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, id)).limit(1);
    if (!row) notFound();
    project = row;
  }

  return (
    <>
      <PageHead title={project.id ? "Edit project" : "New project"} back="/admin/projects">
        {project.id && <DeleteButton action={deleteProject} id={project.id} what="project" />}
      </PageHead>
      <ProjectEditor key={project.id ?? "new"} project={project} created={saved === "1"} />
    </>
  );
}

// Prerender the "new" form; real ids are resolved at request time (behind admin auth).
export function generateStaticParams() {
  return [{ id: "new" }];
}

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default function Page(props: PageProps<"/admin/projects/[id]">) {
  return (
    <>
      <Suspense fallback={null}>
        <RequestTime />
      </Suspense>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-2" />}>
        <EditProject {...props} />
      </Suspense>
    </>
  );
}
