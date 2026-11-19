"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import toast from "react-hot-toast";
import { Check, Copy, Eye, EyeOff, KeyRound, LoaderCircle, ShieldCheck, Sparkles, X } from "lucide-react";
import { changePassword, type PasswordState } from "@/app/admin/security-actions";
import { MIN_LENGTH, SCORE_LABEL, passwordRules, passwordScore } from "@/lib/password-policy";

type Info = { source: "admin" | "env" | "env-hash"; changedAt: string | null };

/** Strong random password from the browser's crypto RNG (one of each character class, then shuffled). */
function generatePassword(length = 20) {
  const sets = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%^&*-_=+?"];
  const all = sets.join("");
  const rand = (n: number) => {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / n) * n; // avoid modulo bias
    do crypto.getRandomValues(buf);
    while (buf[0] >= limit);
    return buf[0] % n;
  };
  const chars = sets.map((s) => s[rand(s.length)]);
  while (chars.length < length) chars.push(all[rand(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function PwInput({
  name,
  label,
  value,
  onChange,
  autoComplete,
  invalid,
  inputRef,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  invalid?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [show, setShow] = useState(false);
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium tracking-wide text-paper/80">{label}</span>
      <span className={`flex items-center rounded-lg border bg-ink transition focus-within:border-volt/60 ${invalid ? "border-red-400/60" : "border-line"}`}>
        <input
          ref={inputRef}
          name={name}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          spellCheck={false}
          autoCapitalize="off"
          required
          maxLength={200}
          aria-invalid={invalid || undefined}
          className="h-11 min-w-0 flex-1 bg-transparent px-3.5 font-mono text-sm outline-none"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="grid size-11 shrink-0 place-items-center text-dim hover:text-paper"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </span>
    </label>
  );
}

function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-5 text-sm font-medium text-ink transition disabled:opacity-50"
    >
      {pending ? <LoaderCircle className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
      {pending ? "Securing…" : "Change password"}
    </button>
  );
}

export default function SecurityPanel({ info }: { info: Info }) {
  const [state, action] = useActionState<PasswordState, FormData>(changePassword, undefined);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [generated, setGenerated] = useState<string | null>(null);
  const currentRef = useRef<HTMLInputElement>(null);

  const rules = passwordRules(next);
  const score = passwordScore(next);
  const allOk = rules.every((r) => r.ok);
  const matches = confirm.length > 0 && confirm === next;

  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => {
      if (state.ok) {
        toast.success("Password changed — other devices were signed out.");
        setCurrent("");
        setNext("");
        setConfirm("");
        setGenerated(null);
      } else if (state.error) {
        toast.error(state.error);
        if (state.field === "current") currentRef.current?.focus();
      }
    }, 0);
    return () => clearTimeout(t);
  }, [state]);

  const changed = info.changedAt
    ? new Date(info.changedAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })
    : null;
  const meterColor = ["bg-red-400", "bg-red-400", "bg-amber-400", "bg-volt", "bg-volt"][score];

  return (
    <section className="rounded-xl border border-line bg-ink-2">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            <ShieldCheck className="size-4 text-volt" /> Admin password
          </h2>
          <p className="mt-1 text-sm text-dim">
            Stored only as a bcrypt hash (cost 12), encrypted in the database. Changing it signs out every other device.
          </p>
        </div>
        <span className="rounded-md border border-line bg-ink px-2.5 py-1 text-xs text-dim">
          {info.source === "admin" ? `Set in admin${changed ? ` · ${changed}` : ""}` : "Using the .env password"}
        </span>
      </div>

      <form action={action} className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-4">
          <PwInput name="current" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" invalid={state?.field === "current"} inputRef={currentRef} />

          <div className="space-y-2">
            <PwInput name="next" label="New password" value={next} onChange={(v) => (setNext(v), setGenerated(null))} autoComplete="new-password" invalid={state?.field === "next"} />
            {/* strength meter */}
            <div className="flex items-center gap-3">
              <div className="grid flex-1 grid-cols-4 gap-1" aria-hidden>
                {[1, 2, 3, 4].map((i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-colors ${next && score >= i ? meterColor : "bg-ink-3"}`} />
                ))}
              </div>
              <span className="w-20 text-right text-xs text-dim" aria-live="polite">
                {next ? SCORE_LABEL[score] : ""}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                const pw = generatePassword();
                setNext(pw);
                setConfirm(pw);
                setGenerated(pw);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-volt hover:underline"
            >
              <Sparkles className="size-3.5" /> Generate a strong password
            </button>
            {generated && (
              <div className="flex items-center gap-2 rounded-lg border border-volt/30 bg-volt/[0.06] p-2.5">
                <code className="min-w-0 flex-1 truncate font-mono text-sm text-paper">{generated}</code>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(generated).then(() => toast.success("Copied — save it in your password manager"))}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-xs hover:border-volt/50"
                >
                  <Copy className="size-3.5" /> Copy
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <PwInput name="confirm" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" invalid={state?.field === "confirm" || (confirm.length > 0 && !matches)} />
            {confirm.length > 0 && (
              <p className={`flex items-center gap-1.5 text-xs ${matches ? "text-volt" : "text-red-300"}`}>
                {matches ? <Check className="size-3.5" /> : <X className="size-3.5" />} {matches ? "Passwords match" : "Passwords don't match yet"}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-dim">Max 5 attempts per 15 minutes · you&apos;ll get an email when it changes.</p>
            <Submit disabled={!current || !allOk || !matches} />
          </div>
        </div>

        {/* requirements */}
        <div className="rounded-lg border border-line bg-ink/50 p-4">
          <p className="text-xs font-medium tracking-wide text-paper/80">Requirements</p>
          <ul className="mt-3 space-y-2">
            {rules.map((r) => (
              <li key={r.id} className={`flex items-start gap-2 text-xs transition-colors ${r.ok ? "text-paper" : "text-dim"}`}>
                <span className={`mt-px grid size-4 shrink-0 place-items-center rounded-full border ${r.ok ? "border-volt bg-volt text-ink" : "border-line"}`}>
                  {r.ok && <Check className="size-3" />}
                </span>
                {r.label}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[11px] leading-relaxed text-dim">
            Tip: a long passphrase ({MIN_LENGTH}+ characters, with a number and symbol) is both strong and easy to type.
          </p>
        </div>
      </form>
    </section>
  );
}
