"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { Cloud, Fingerprint, LoaderCircle, Monitor, Plus, Trash2 } from "lucide-react";
import { passkeyRegister, passkeyRegisterOptions, passkeyRemove } from "@/app/admin/security-actions";
import { confirmDialog } from "@/components/admin/confirm";

type Passkey = { id: string; name: string; deviceType?: string; backedUp?: boolean; createdAt: string; lastUsedAt?: string | null };

const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }) : "never";

/** A friendly default name from the browser ("Windows PC", "Android phone", …). */
function guessName() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Android/i.test(ua)) return "Android phone";
  if (/iPhone|iPad/i.test(ua)) return "iPhone";
  if (/Mac OS X/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows PC (Windows Hello)";
  return "Passkey";
}

export default function PasskeysPanel({ passkeys }: { passkeys: Passkey[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!browserSupportsWebAuthn()) {
      toast.error("This browser doesn't support passkeys.");
      return;
    }
    setBusy(true);
    try {
      const r = await passkeyRegisterOptions(password);
      if (!r.options) throw new Error(r.error ?? "Couldn't start.");
      // Chrome asks where to save it (this device with Windows Hello / fingerprint, Google Password Manager,
      // or a phone via QR code), then for the fingerprint, face or PIN.
      const response = await startRegistration({ optionsJSON: r.options });
      const out = await passkeyRegister(response, name || guessName());
      if (!out.passkey) throw new Error(out.error ?? "Couldn't save the passkey.");
      toast.success(`Passkey "${out.passkey.name}" added`);
      setAdding(false);
      setName("");
      setPassword("");
      router.refresh();
    } catch (err) {
      const n = (err as Error).name;
      toast.error(n === "NotAllowedError" || n === "AbortError" ? "Cancelled." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(p: Passkey) {
    const ok = await confirmDialog({
      title: `Remove "${p.name}"?`,
      message: "This device or account won't be able to sign in with this passkey any more. You can add it again later.",
      confirmLabel: "Remove passkey",
      tone: "danger",
    });
    if (!ok) return;
    const r = await passkeyRemove(p.id);
    if (r.error) toast.error(r.error);
    else {
      toast.success("Passkey removed");
      router.refresh();
    }
  }

  return (
    <section className="rounded-xl border border-line bg-ink-2">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            <Fingerprint className="size-4 text-volt" /> Passkeys (fingerprint, face or PIN)
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-dim">
            Sign in without a password: Windows Hello on this PC, Touch ID / Face ID, or your phone&apos;s fingerprint (scan the QR code Chrome
            shows). Every sign-in needs your biometric or device PIN, so a passkey is two-factor on its own.
          </p>
        </div>
        {!adding && (
          <button
            type="button"
            onClick={() => (setName(guessName()), setAdding(true))}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink"
          >
            <Plus className="size-4" /> Add a passkey
          </button>
        )}
      </div>

      <div className="space-y-4 p-5">
        {adding && (
          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-volt/30 bg-volt/[0.05] p-4">
            <label className="block min-w-56 flex-1 space-y-1.5">
              <span className="text-xs font-medium text-paper/80">Name (so you can tell them apart)</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
                className="w-full rounded-lg border border-line bg-ink px-3.5 py-2.5 text-sm outline-none focus:border-volt/60"
              />
            </label>
            <label className="block min-w-48 flex-1 space-y-1.5">
              <span className="text-xs font-medium text-paper/80">Your admin password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-lg border border-line bg-ink px-3.5 py-2.5 text-sm outline-none focus:border-volt/60"
              />
            </label>
            <button
              type="button"
              disabled={busy || !password}
              onClick={add}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-volt px-4 text-sm font-medium text-ink disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Fingerprint className="size-4" />}
              {busy ? "Follow your browser…" : "Create passkey"}
            </button>
            <button type="button" onClick={() => setAdding(false)} className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm">
              Cancel
            </button>
          </div>
        )}

        {passkeys.length ? (
          <ul className="divide-y divide-line">
            {passkeys.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-ink text-dim">
                    {p.backedUp ? <Cloud className="size-4" /> : <Monitor className="size-4" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm">{p.name}</p>
                    <p className="text-xs text-dim">
                      {p.backedUp ? "Synced passkey" : "This device only"} · added {when(p.createdAt)} · last used {when(p.lastUsedAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => remove(p)}
                  aria-label={`Remove passkey ${p.name}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-dim transition hover:border-red-400/50 hover:text-red-300"
                >
                  <Trash2 className="size-3.5" /> Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          !adding && <p className="text-sm text-dim">No passkeys yet. Add one on this PC, then another from your phone.</p>
        )}
      </div>
    </section>
  );
}
