import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { authSetupProblems, isAdmin } from "@/lib/auth";
import { hasPasskeys } from "@/lib/passkeys";
import LoginForm from "./LoginForm";

/**
 * Checked on every request (not at build time), so adding the env vars on the host
 * and redeploying is all it takes — the page never gets stuck on an old answer.
 */
async function LoginGate() {
  await connection();
  if (await isAdmin()) redirect("/admin");
  const problems = await authSetupProblems();
  if (problems.length === 0) return <LoginForm passkeys={await hasPasskeys()} />;

  const dev = process.env.NODE_ENV !== "production";
  return (
    <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-5 text-sm leading-relaxed text-dim">
      <p className="font-medium text-amber-300">Admin login isn&apos;t set up yet.</p>
      <ul className="mt-3 list-disc space-y-1 pl-5">
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <p className="mt-3">
        {dev ? (
          <>
            Add them to <code className="text-paper">.env.local</code> and restart the dev server.
          </>
        ) : (
          <>
            Add them in your host&apos;s environment variables (Netlify: <span className="text-paper">Site configuration &gt; Environment variables</span>), then
            redeploy.
          </>
        )}
      </p>
    </div>
  );
}

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default function LoginPage() {
  return (
    <main data-admin className="grid min-h-svh place-items-center p-5">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <LogoMark className="size-10" />
          <div>
            <p className="font-medium">Portfolio admin</p>
            <p className="text-sm text-dim">Blog, projects & experience</p>
          </div>
        </div>
        <Suspense fallback={<div className="h-44 animate-pulse rounded-xl bg-ink-2" />}>
          <LoginGate />
        </Suspense>
      </div>
    </main>
  );
}
