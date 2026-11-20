import { connection } from "next/server";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import KnowledgeEditor from "@/components/admin/KnowledgeEditor";
import { aboutMe } from "@/data/about-me";
import { githubKnowledge, githubKnowledgeGeneratedAt } from "@/data/knowledge.generated";
import { settingsForAdmin } from "@/lib/settings";
import { getSettings } from "@/lib/settings";
import type { WebSource } from "@/app/admin/knowledge-actions";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function KnowledgePage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="AI knowledge" /><NoDb /></>);

  const s = await getSettings(["ai.knowledge", "ai.github", "ai.githubAt", "ai.sources"]);
  let sources: WebSource[] = [];
  try {
    sources = JSON.parse(s["ai.sources"] || "[]");
  } catch {}
  const saved = (await settingsForAdmin()).find((r) => r.key === "ai.knowledge")?.source === "admin";
  const initial = saved ? s["ai.knowledge"] : aboutMe.trim();
  const githubText = s["ai.github"] || githubKnowledge;
  const repos = Number(githubText.match(/OWN PUBLIC REPOSITORIES \((\d+)/)?.[1] ?? 0);

  return (
    <>
      <PageHead title="AI knowledge" />
      <p className="-mt-4 mb-6 max-w-3xl text-sm text-dim">
        Everything the “Ask my AI” assistant knows comes from: your profile &amp; settings, projects, experience and blog posts (all
        automatic), plus the notes, web sources and GitHub data on this page.
      </p>
      <KnowledgeEditor
        initial={initial}
        usingFile={!saved}
        github={{
          at: s["ai.githubAt"] || githubKnowledgeGeneratedAt,
          repos,
          chars: githubText.length,
          source: s["ai.github"] ? "admin" : "file",
        }}
        sources={sources}
      />
    </>
  );
}
