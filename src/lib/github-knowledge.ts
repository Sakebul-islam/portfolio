import "server-only";

/**
 * Collects Sakebul's PUBLIC GitHub data as plain text for the AI's knowledge
 * (same logic as scripts/build-knowledge.mjs, runnable from the admin panel).
 */
const USER = "Sakebul-islam";
const MAX_READMES = 20;
const README_CHARS = 1800;
const SECRET_LINE = /pass(word|code)?\b|credential|secret|token|api[\s_-]?key|private key|\.env/i;

const headers: Record<string, string> = {
  Accept: "application/vnd.github+json",
  "User-Agent": "portfolio-knowledge-builder",
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};

type Repo = {
  name: string;
  fork: boolean;
  archived: boolean;
  language: string | null;
  stargazers_count: number;
  pushed_at: string;
  description: string | null;
  homepage: string | null;
  topics?: string[];
  default_branch: string;
};

async function api<T>(url: string): Promise<T> {
  const res = await fetch(`https://api.github.com${url}`, { headers, cache: "no-store" });
  if (!res.ok) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (res.status === 403 && remaining === "0") throw new Error("GitHub rate limit reached — try again in an hour.");
    throw new Error(`GitHub returned ${res.status}.`);
  }
  return res.json() as Promise<T>;
}

async function readme(repo: Repo) {
  for (const file of ["README.md", "readme.md", "Readme.md"]) {
    const res = await fetch(`https://raw.githubusercontent.com/${USER}/${repo.name}/${repo.default_branch}/${file}`, { cache: "no-store" });
    if (res.ok) return res.text();
  }
  return "";
}

function clean(md: string) {
  return md
    .split("\n")
    .filter((line) => !SECRET_LINE.test(line))
    .join("\n")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email removed]")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/[*_`>|]/g, "")
    .replace(/-{3,}/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim()
    .slice(0, README_CHARS);
}

export async function collectGithubKnowledge() {
  const user = await api<{ name?: string; bio?: string; company?: string; location?: string; blog?: string; public_repos: number; followers: number; created_at?: string }>(
    `/users/${USER}`,
  );
  const repos = (await api<Repo[]>(`/users/${USER}/repos?per_page=100&sort=pushed`)).filter((r) => !r.fork && !r.archived);
  repos.sort((a, b) => b.stargazers_count - a.stargazers_count || Date.parse(b.pushed_at) - Date.parse(a.pushed_at));

  const lines: string[] = [`GITHUB PROFILE (github.com/${USER})`];
  if (user.name) lines.push(`Name: ${user.name}`);
  if (user.bio) lines.push(`Bio: ${user.bio}`);
  if (user.company) lines.push(`Company: ${user.company}`);
  if (user.location) lines.push(`Location: ${user.location}`);
  if (user.blog) lines.push(`Website: ${user.blog}`);
  lines.push(`Public repositories: ${user.public_repos}; followers: ${user.followers}; on GitHub since ${user.created_at?.slice(0, 4)}.`);

  const langCount: Record<string, number> = {};
  for (const r of repos) if (r.language) langCount[r.language] = (langCount[r.language] ?? 0) + 1;
  lines.push(
    `Languages across own repos: ${Object.entries(langCount)
      .sort((a, b) => b[1] - a[1])
      .map(([l, n]) => `${l} (${n})`)
      .join(", ")}.`,
    "",
    `OWN PUBLIC REPOSITORIES (${repos.length}, most relevant first)`,
  );

  let withReadme = 0;
  for (const r of repos) {
    const meta = [r.language, r.stargazers_count ? `${r.stargazers_count}★` : "", `updated ${r.pushed_at.slice(0, 7)}`].filter(Boolean).join(", ");
    lines.push(
      `- ${r.name} (${meta})${r.description ? `: ${r.description}` : ""}${r.homepage ? ` — live: ${r.homepage}` : ""}${
        r.topics?.length ? ` [topics: ${r.topics.join(", ")}]` : ""
      }`,
    );
    if (withReadme < MAX_READMES) {
      const text = clean(await readme(r));
      if (text.length > 80) {
        lines.push(`  README summary: ${text.replace(/\n/g, " / ")}`);
        withReadme++;
      }
    }
  }
  return { text: lines.join("\n"), repos: repos.length, readmes: withReadme };
}
