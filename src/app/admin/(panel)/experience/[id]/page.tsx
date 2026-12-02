import { connection } from "next/server";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import RequestTime from "@/components/admin/RequestTime";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isUuid } from "@/lib/ids";
import { requireAdmin } from "@/lib/auth";
import { deleteJob } from "@/app/admin/actions";
import JobEditor, { type JobInput } from "@/components/admin/JobEditor";
import { DeleteButton } from "@/components/admin/fields";
import { NoDb, PageHead } from "@/components/admin/PageHead";

const blank: JobInput = {
  title: "",
  company: "",
  monogram: "",
  logo: "",
  type: "Full-time",
  mode: "On-site",
  location: "",
  start: "",
  end: null,
  summary: "",
  highlights: [],
  products: [],
  stack: [],
  sortOrder: 0,
};

async function EditJob({ params, searchParams }: PageProps<"/admin/experience/[id]">) {
  await requireAdmin(); // full session check — this data never loads for anyone else
  await connection(); // admin is always live data (request-time)
  const { id } = await params;
  const { saved } = await searchParams;
  if (!db) return (<><PageHead title="Experience" back="/admin/experience" /><NoDb /></>);

  let job = blank;
  if (id !== "new") {
    if (!isUuid(id)) notFound();
    const [row] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, id)).limit(1);
    if (!row) notFound();
    job = row;
  }

  return (
    <>
      <PageHead title={job.id ? "Edit role" : "Add role"} back="/admin/experience">
        {job.id && <DeleteButton action={deleteJob} id={job.id} what="role" />}
      </PageHead>
      <JobEditor key={job.id ?? "new"} job={job} created={saved === "1"} />
    </>
  );
}

// Prerender the "new" form; real ids are resolved at request time (behind admin auth).
export function generateStaticParams() {
  return [{ id: "new" }];
}

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default function Page(props: PageProps<"/admin/experience/[id]">) {
  return (
    <>
      <Suspense fallback={null}>
        <RequestTime />
      </Suspense>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-ink-2" />}>
        <EditJob {...props} />
      </Suspense>
    </>
  );
}
