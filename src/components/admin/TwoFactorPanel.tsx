"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Copy, Download, KeyRound, LoaderCircle, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import {
  confirmTwoFactor,
  newRecoveryCodes,
  startTwoFactor,
  turnOffTwoFactor,
  type TwoFactorState,
} from "@/app/admin/security-actions";

type Status = { enabled: boolean; enabledAt: string | null; recoveryLeft: number; bypassed: boolean };

const input =
  "w-full rounded-lg border border-line bg-ink px-3.5 py-2.5 font-mono text-sm tracking-widest outline-none focus:border-volt/60";
const primary = "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-60";
const ghost = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line px-4 text-sm transition hover:border-volt/50 disabled:opacity-60";

function CodeInput({ name = "code", label = "6-digit code from the app", allowRecovery = false }: { name?: string; label?: string; allowRecovery?: boolean }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-paper/80">{label}</span>
      <input
        name={name}
        required
        autoComplete="one-time-code"
        inputMode={allowRecovery ? "text" : "numeric"}
        maxLength={allowRecovery ? 20 : 7}
        placeholder={allowRecovery ? "123456 or xxxx-xxxx" : "123456"}
        spellCheck={false}
        autoCapitalize="off"
        className={input}
      />
    </label>
  );
}

/** The recovery codes, shown once, with copy and download. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = `sakebul.com admin — recovery codes\nEach code works once. Keep them somewhere safe (password manager or printed).\n\n${codes.join("\n")}\n`;
  return (
    <div className="space-y-4 rounded-lg border border-volt/30 bg-volt/[0.05] p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        <KeyRound className="size-4 text-volt" /> Save your recovery codes now
      </p>
      <p className="text-xs leading-relaxed text-dim">
        If you lose your phone, each code signs you in once. They won&apos;t be shown again, so store them in your password manager or print
        them.
      </p>
      <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
        {codes.map((c) => (
          <li key={c} className="rounded-md border border-line bg-ink px-3 py-1.5 text-center">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ghost} onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Recovery codes copied"))}>
          <Copy className="size-4" /> Copy
        </button>
        <button
          type="button"
          className={ghost}
          onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
            a.download = "sakebul-admin-recovery-codes.txt";
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          <Download className="size-4" /> Download
        </button>
        <button type="button" className={primary} onClick={onDone}>
          I&apos;ve saved them
        </button>
      </div>
    </div>
  );
}

function SetupFlow({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const [setup, setSetup] = useState<TwoFactorState>(undefined);
  const [starting, startTransition] = useTransition();
  const [password, setPassword] = useState("");
  const [state, action, pending] = useActionState(confirmTwoFactor, undefined);

  // Step 0: confirm the password, so a stolen session can't plant its own 2FA secret.
  if (!setup?.setup && !state?.recoveryCodes) {
    return (
      <form
        className="max-w-sm space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const r = await startTwoFactor(password);
            if (r?.error) toast.error(r.error);
            setSetup(r);
            setPassword("");
          });
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-paper/80">Confirm your admin password</span>
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        </label>
        {setup?.error && <p className="text-sm text-red-300">{setup.error}</p>}
        <div className="flex gap-2">
          <button disabled={starting} className={primary}>
            {starting ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Continue
          </button>
          <button type="button" onClick={onCancel} className={ghost}>
            Cancel
          </button>
        </div>
      </form>
    );
  }

  if (state?.recoveryCodes) {
    return (
      <RecoveryCodes
        codes={state.recoveryCodes}
        onDone={() => {
          toast.success("Two-factor sign-in is on");
          router.refresh();
        }}
      />
    );
  }
  if (!setup?.setup) return null;

  return (
    <div className="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
      <div className="space-y-2">
        {/* QR code made on the server from our own secret — no third-party service sees it. */}
        <div className="overflow-hidden rounded-lg bg-white p-2 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: setup.setup.qrSvg }} />
        <p className="text-center text-[11px] text-dim">Scan with your authenticator app</p>
      </div>
      <form action={action} className="space-y-4">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-dim">
          <li>Open Google Authenticator, Microsoft Authenticator, 1Password or Authy.</li>
          <li>Add an account and scan the QR code. Or type this key:</li>
        </ol>
        <code className="block break-all rounded-lg border border-line bg-ink px-3 py-2 font-mono text-xs text-paper">{setup.setup.secret}</code>
        <CodeInput label="3. Enter the 6-digit code the app shows" />
        {state?.error && <p className="text-sm text-red-300" role="alert">{state.error}</p>}
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className={primary}>
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Turn on
          </button>
          <button type="button" onClick={onCancel} className={ghost}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

function EnabledView({ status }: { status: Status }) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "codes" | "off">("idle");
  const [codesState, codesAction, codesPending] = useActionState(newRecoveryCodes, undefined);
  const [offState, offAction, offPending] = useActionState(turnOffTwoFactor, undefined);

  useEffect(() => {
    if (!offState?.disabled) return;
    toast.success("Two-factor sign-in is off");
    router.refresh();
  }, [offState, router]);

  if (codesState?.recoveryCodes) {
    return <RecoveryCodes codes={codesState.recoveryCodes} onDone={() => router.refresh()} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-sm">
        <span className="inline-flex items-center gap-2 rounded-full border border-volt/40 bg-volt/10 px-3 py-1 text-volt">
          <span className="size-2 rounded-full bg-volt" /> On
        </span>
        <span className="text-dim">
          since{" "}
          {status.enabledAt ? new Date(status.enabledAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }) : "—"}
        </span>
        <span className={status.recoveryLeft <= 3 ? "text-amber-300" : "text-dim"}>{status.recoveryLeft} recovery codes left</span>
      </div>

      {mode === "idle" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ghost} onClick={() => setMode("codes")}>
            <KeyRound className="size-4" /> New recovery codes
          </button>
          <button type="button" className={`${ghost} hover:border-red-400/50 hover:text-red-300`} onClick={() => setMode("off")}>
            <ShieldOff className="size-4" /> Turn off
          </button>
        </div>
      )}

      {mode === "codes" && (
        <form action={codesAction} className="max-w-sm space-y-3">
          <CodeInput />
          {codesState?.error && <p className="text-sm text-red-300">{codesState.error}</p>}
          <div className="flex gap-2">
            <button disabled={codesPending} className={primary}>
              {codesPending && <LoaderCircle className="size-4 animate-spin" />} Make new codes
            </button>
            <button type="button" className={ghost} onClick={() => setMode("idle")}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {mode === "off" && (
        <form action={offAction} className="max-w-sm space-y-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-paper/80">Admin password</span>
            <input name="password" type="password" required autoComplete="current-password" className={input} />
          </label>
          <CodeInput label="Code from the app (or a recovery code)" allowRecovery />
          {offState?.error && <p className="text-sm text-red-300">{offState.error}</p>}
          <div className="flex gap-2">
            <button disabled={offPending} className="inline-flex h-10 items-center gap-2 rounded-lg bg-red-500/90 px-4 text-sm font-medium text-white disabled:opacity-60">
              {offPending && <LoaderCircle className="size-4 animate-spin" />} Turn off 2FA
            </button>
            <button type="button" className={ghost} onClick={() => setMode("idle")}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function TwoFactorPanel({ status }: { status: Status }) {
  const [setting, setSetting] = useState(false);
  return (
    <section className="rounded-xl border border-line bg-ink-2">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            <Smartphone className="size-4 text-volt" /> Two-factor sign-in
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-dim">
            After your password, sign-in also asks for a 6-digit code from an authenticator app on your phone. Someone who learns your password
            still can&apos;t get in.
          </p>
        </div>
      </div>
      <div className="p-5">
        {status.bypassed && (
          <p className="mb-4 rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-xs text-amber-200">
            ADMIN_2FA_OFF=1 is set on the server, so the code step is skipped at sign-in. Remove it once you&apos;re back in.
          </p>
        )}
        {status.enabled ? (
          <EnabledView status={status} />
        ) : setting ? (
          <SetupFlow onCancel={() => setSetting(false)} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-ink px-3 py-1 text-sm text-dim">
              <span className="size-2 rounded-full bg-dim" /> Off
            </span>
            <button type="button" className={primary} onClick={() => setSetting(true)}>
              <ShieldCheck className="size-4" /> Set up two-factor sign-in
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
