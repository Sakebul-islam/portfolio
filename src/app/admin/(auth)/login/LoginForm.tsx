"use client";
import { useActionState, useState } from "react";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldAlert } from "lucide-react";
import { login } from "@/app/admin/actions";

export default function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);
  const locked = Boolean(state?.locked);

  return (
    <form action={action} className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-paper/80">Password</span>
        <span className="relative block">
          <input
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            autoFocus
            maxLength={200}
            spellCheck={false}
            autoCapitalize="off"
            className="w-full rounded-lg border border-line bg-ink py-2.5 pr-11 pl-3.5 text-sm outline-none focus:border-volt/60"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
            title={show ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-dim transition hover:text-paper"
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </span>
      </label>

      {state?.error && (
        <p className={`flex items-start gap-2 text-sm ${locked ? "text-amber-300" : "text-red-400"}`} role="alert">
          {locked && <ShieldAlert className="mt-0.5 size-4 shrink-0" />}
          {state.error}
        </p>
      )}

      <button
        disabled={pending}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-volt text-sm font-medium text-ink disabled:opacity-60"
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <LockKeyhole className="size-4" />}
        {pending ? "Checking…" : "Sign in"}
      </button>
    </form>
  );
}
