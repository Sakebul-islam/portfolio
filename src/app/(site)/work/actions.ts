"use server";
import { getWorkProjects } from "@/lib/content";
import { projectKind, type Project, type ProjectKind } from "@/lib/data";

/** How many project cards /work renders at a time (the first batch on the server, the rest while scrolling). */
const PAGE = 6;

export type WorkPage = { items: Project[]; total: number };

/** The next batch of visible projects for /work's infinite scroll (from the cached project list). */
export async function loadWorkPage(kind: "all" | ProjectKind, offset: number): Promise<WorkPage> {
  const valid = kind === "all" || kind === "fullstack" || kind === "nextjs" || kind === "html";
  const all = await getWorkProjects(); // same order as the server-rendered first batch
  const list = valid && kind !== "all" ? all.filter((p) => projectKind(p) === kind) : all;
  const start = Number.isInteger(offset) && offset > 0 ? Math.min(offset, list.length) : 0;
  return { items: list.slice(start, start + PAGE), total: list.length };
}
