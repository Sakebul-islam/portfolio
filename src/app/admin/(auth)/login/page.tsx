import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { authConfigured, isAdmin } from "@/lib/auth";
import LoginForm from "./LoginForm";

async function AlreadyIn() {
  if (await isAdmin()) redirect("/admin");
  return null;
}

export default function LoginPage() {
  const configured = authConfigured();
  return (
    <main className="grid min-h-svh place-items-center p-5">
      <Suspense fallback={null}>
        <AlreadyIn />
      </Suspense>
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <LogoMark className="size-10" />
          <div>
            <p className="font-medium">Portfolio admin</p>
            <p className="text-sm text-dim">Blog, projects & experience</p>
          </div>
        </div>
        {configured ? (
          <LoginForm />
        ) : (
          <div className="rounded-xl border border-line bg-ink-2 p-5 text-sm leading-relaxed text-dim">
            <p className="font-medium text-paper">Admin login isn&apos;t set up yet.</p>
            <p className="mt-2">
              Add <code className="text-volt">ADMIN_PASSWORD</code> and <code className="text-volt">ADMIN_SECRET</code> to{" "}
              <code>.env.local</code>, then restart the dev server.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
