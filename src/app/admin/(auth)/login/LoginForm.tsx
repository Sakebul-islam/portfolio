"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, startAuthentication, WebAuthnAbortService } from "@simplewebauthn/browser";
import { Eye, EyeOff, Fingerprint, KeyRound, LoaderCircle, LockKeyhole, ShieldAlert, Smartphone } from "lucide-react";
import { login, loginTwoFactor, passkeyLogin, passkeyLoginOptions } from "@/app/admin/actions";

function ErrorLine({ error, locked }: { error?: string; locked?: boolean }) {
  if (!error) return null;
  return (
    <p className={`flex items-start gap-2 text-sm ${locked ? "text-amber-300" : "text-red-400"}`} role="alert">
      {locked && <ShieldAlert className="mt-0.5 size-4 shrink-0" />}
      {error}
    </p>
  );
}

/** Step 2: the authenticator code (or a recovery code). */
function CodeStep({ onRestart }: { onRestart: () => void }) {
  const [state, action, pending] = useActionState(loginTwoFactor, { twoFactor: true });
  const [recovery, setRecovery] = useState(false);
  // A timeout or lock-out sends the user back to the password.
  const expired = state && !state.twoFactor;

  return (
    <form action={action} className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-ink-3 text-paper">
          {recovery ? <KeyRound className="size-4" /> : <Smartphone className="size-4" />}
        </span>
        <p className="text-sm text-dim">
          {recovery
            ? "Enter one of your recovery codes. Each code works only once."
            : "Open your authenticator app and enter the 6-digit code for sakebul.com."}
        </p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-paper/80">{recovery ? "Recovery code" : "Authentication code"}</span>
        <input
          key={recovery ? "recovery" : "totp"}
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={recovery ? "text" : "numeric"}
          pattern={recovery ? undefined : "[0-9 ]{6,7}"}
          maxLength={recovery ? 20 : 7}
          placeholder={recovery ? "xxxx-xxxx" : "123 456"}
          spellCheck={false}
          autoCapitalize="off"
          className="w-full rounded-lg border border-line bg-ink px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.3em] outline-none focus:border-paper/40"
        />
      </label>

      <ErrorLine error={state?.error} locked={state?.locked} />

      {expired ? (
        <button type="button" onClick={onRestart} className="flex h-10 w-full items-center justify-center rounded-lg border border-line text-sm hover:border-paper/30">
          Back to password
        </button>
      ) : (
        <button
          disabled={pending}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-volt text-sm font-medium text-ink disabled:opacity-60"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin" /> : <LockKeyhole className="size-4" />}
          {pending ? "Checking…" : "Verify"}
        </button>
      )}

      <div className="flex justify-between text-xs">
        <button type="button" onClick={() => setRecovery((r) => !r)} className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper">
          {recovery ? "Use the authenticator app" : "Lost your phone? Use a recovery code"}
        </button>
        <button type="button" onClick={onRestart} className="text-dim hover:text-paper">
          Start over
        </button>
      </div>
    </form>
  );
}

/**
 * Passkey sign-in: the browser asks for the fingerprint / face / PIN (Windows Hello, Touch ID, Android) or
 * shows a QR code for a phone. `autofill` = Chrome's quiet suggestion in the email field's dropdown.
 */
async function signInWithPasskey(autofill: boolean, remember: boolean): Promise<string | null> {
  const r = await passkeyLoginOptions();
  if (!r.options) return r.error ?? "Passkey sign-in isn't available.";
  let response;
  try {
    response = await startAuthentication({ optionsJSON: r.options, useBrowserAutofill: autofill });
  } catch (err) {
    const name = (err as Error).name;
    if (name === "AbortError" || name === "NotAllowedError") return autofill ? null : "Passkey sign-in was cancelled.";
    return (err as Error).message;
  }
  const out = await passkeyLogin(response, remember); // redirects to /admin on success
  return out?.error ?? null;
}

function PasskeyButton({ rememberRef }: { rememberRef: React.RefObject<HTMLInputElement | null> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const e = await signInWithPasskey(false, Boolean(rememberRef.current?.checked));
          setError(e);
          setBusy(false);
        }}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm transition hover:border-paper/30 hover:text-paper disabled:opacity-60"
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Fingerprint className="size-4" />}
        {busy ? "Waiting for your fingerprint, face or PIN…" : "Sign in with a passkey"}
      </button>
      {error && (
        <p className="text-sm text-red-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function LoginForm({ passkeys = false }: { passkeys?: boolean }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);
  const rememberRef = useRef<HTMLInputElement>(null);
  const [webauthn, setWebauthn] = useState(false);

  // Offer saved passkeys right in the email field's autofill (Chrome, Safari, Edge).
  useEffect(() => {
    if (!passkeys || !browserSupportsWebAuthn()) return;
    let live = true;
    const t = setTimeout(() => live && setWebauthn(true), 0);
    browserSupportsWebAuthnAutofill().then((ok) => {
      if (ok && live) void signInWithPasskey(true, false).catch(() => {});
    });
    return () => {
      live = false;
      clearTimeout(t);
      WebAuthnAbortService.cancelCeremony();
    };
  }, [passkeys]);
  const [restarts, setRestarts] = useState(0);
  const [restartedAt, setRestartedAt] = useState<typeof state>(undefined);
  const locked = Boolean(state?.locked);

  // Password accepted and 2FA is on → step 2 (until the user starts over).
  if (state?.twoFactor && state !== restartedAt) {
    return (
      <CodeStep
        key={restarts}
        onRestart={() => {
          setRestartedAt(state);
          setRestarts((n) => n + 1);
        }}
      />
    );
  }

  return (
    // method="post" + a username field + autocomplete hints let Chrome, Safari and password managers offer to
    // save and fill the sign-in.
    <form action={action} method="post" className="space-y-4 rounded-xl border border-line bg-ink-2 p-5">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-paper/80">Email</span>
        <input
          name="email"
          type="email"
          autoComplete="username webauthn"
          required
          autoFocus
          maxLength={254}
          spellCheck={false}
          autoCapitalize="off"
          className="w-full rounded-lg border border-line bg-ink px-3.5 py-2.5 text-sm outline-none focus:border-paper/40"
        />
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-paper/80">Password</span>
        <span className="relative block">
          <input
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            maxLength={200}
            spellCheck={false}
            autoCapitalize="off"
            className="w-full rounded-lg border border-line bg-ink py-2.5 pr-11 pl-3.5 text-sm outline-none focus:border-paper/40"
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

      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-dim select-none">
        <input ref={rememberRef} name="remember" type="checkbox" className="size-4 accent-[#d4ff3f]" />
        Remember me for 30 days
      </label>

      <ErrorLine error={state?.twoFactor ? undefined : state?.error} locked={locked} />

      <button
        disabled={pending}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-volt text-sm font-medium text-ink disabled:opacity-60"
      >
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <LockKeyhole className="size-4" />}
        {pending ? "Checking…" : "Sign in"}
      </button>

      {webauthn && (
        <>
          <div className="flex items-center gap-3 text-xs text-dim" aria-hidden>
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>
          <PasskeyButton rememberRef={rememberRef} />
        </>
      )}
    </form>
  );
}
