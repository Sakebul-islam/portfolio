"use client";
import { confirmDialog } from "@/components/admin/confirm";
import { useActionState, useEffect, useState, useTransition } from "react";
import toast from "react-hot-toast";
import { Eye, EyeOff, PlugZap, RotateCcw } from "lucide-react";
import { resetSettings, saveSettings, testIntegration } from "@/app/admin/settings-actions";
import type { SettingDef } from "@/lib/settings-registry";
import { SaveButton, inputCls } from "./fields";

export type AdminSettingValue = {
  key: string;
  source: "admin" | "env" | "default" | "none";
  value: string;
  masked: string;
  updatedAt: string | null;
};

const SOURCE: Record<AdminSettingValue["source"], { label: string; cls: string }> = {
  admin: { label: "Saved here", cls: "bg-volt/15 text-volt" },
  env: { label: "From .env", cls: "bg-sky-400/15 text-sky-300" },
  default: { label: "Default", cls: "bg-ink-3 text-dim" },
  none: { label: "Not set", cls: "bg-amber-400/10 text-amber-300" },
};

function SecretInput({ def, current }: { def: SettingDef; current: AdminSettingValue }) {
  const [show, setShow] = useState(false);
  // Long secrets (e.g. a pasted .json key file) need a multi-line box; it's blurred until focused.
  if (def.type === "textarea")
    return (
      <textarea
        name={def.key}
        rows={4}
        autoComplete="off"
        spellCheck={false}
        placeholder={current.masked ? `${current.masked} — leave blank to keep` : def.placeholder || "Paste the key"}
        className={`${inputCls} font-mono text-xs [&:not(:focus)]:blur-[3px]`}
      />
    );
  return (
    <span className="relative block">
      <input
        name={def.key}
        type={show ? "text" : "password"}
        autoComplete="off"
        spellCheck={false}
        placeholder={current.masked ? `${current.masked} — leave blank to keep` : "Paste the key"}
        className={`${inputCls} pr-11 font-mono`}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide" : "Show"}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-dim hover:text-paper"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </span>
  );
}

export default function SettingsSection({
  id,
  title,
  description,
  defs,
  values,
  testable,
}: {
  id: string;
  title: string;
  description: string;
  defs: SettingDef[];
  values: Record<string, AdminSettingValue>;
  testable?: boolean;
}) {
  const [state, action] = useActionState(saveSettings, undefined);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (state?.error) toast.error(state.error);
    else if (state?.ok) toast.success(`${title} saved`);
  }, [state, title]);

  return (
    <section id={id} className="scroll-mt-6 rounded-xl border border-line bg-ink-2">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5">
        <div>
          <h2 className="font-medium">{title}</h2>
          <p className="mt-0.5 text-sm text-dim">{description}</p>
        </div>
        <div className="flex gap-2">
          {testable && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const t = toast.loading("Testing connection…");
                  const r = await testIntegration(id as "ai" | "email" | "media");
                  if (r?.ok) toast.success(r.message ?? "Connected", { id: t, duration: 5000 });
                  else toast.error(r?.error ?? "Failed", { id: t, duration: 7000 });
                })
              }
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-dim transition hover:border-volt/40 hover:text-paper disabled:opacity-50"
            >
              <PlugZap className="size-4" /> Test connection
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            title="Remove the values saved here and use .env / defaults"
            onClick={async () => {
              const ok = await confirmDialog({
                title: `Reset “${title}”?`,
                message: "The values saved here are removed and the .env / default values are used again.",
                confirmLabel: "Reset",
                tone: "danger",
                icon: "warning",
              });
              if (!ok) return;
              start(async () => {
                const r = await resetSettings(id);
                if (r?.ok) toast.success(r.message ?? "Reset");
                else toast.error(r?.error ?? "Failed");
              });
            }}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-dim transition hover:text-paper disabled:opacity-50"
          >
            <RotateCcw className="size-4" /> Reset
          </button>
        </div>
      </header>

      <form action={action} className="space-y-5 p-5">
        <input type="hidden" name="_group" value={id} />
        <div className="grid gap-5 sm:grid-cols-2">
          {defs.map((def) => {
            const cur = values[def.key];
            const badge = SOURCE[cur?.source ?? "none"];
            return (
              <label key={def.key} className={`block space-y-1.5 ${def.type === "textarea" ? "sm:col-span-2" : ""}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium tracking-wide text-paper/80">{def.label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[0.65rem] ${badge.cls}`}>{badge.label}</span>
                </span>
                {def.type === "toggle" ? (
                  <span className="flex items-center gap-3 rounded-lg border border-line bg-ink px-3.5 py-2.5 text-sm">
                    <input
                      type="checkbox"
                      name={def.key}
                      defaultChecked={cur?.value !== "false"}
                      className="size-4 accent-[var(--volt)]"
                    />
                    Enabled
                  </span>
                ) : def.secret ? (
                  <SecretInput def={def} current={cur} />
                ) : def.type === "textarea" ? (
                  <textarea name={def.key} defaultValue={cur?.value ?? ""} rows={3} placeholder={def.placeholder} className={inputCls} />
                ) : (
                  <input
                    name={def.key}
                    type={def.type === "url" ? "url" : def.type === "email" ? "email" : def.type === "tel" ? "tel" : "text"}
                    defaultValue={cur?.value ?? ""}
                    placeholder={def.placeholder}
                    className={inputCls}
                  />
                )}
                {def.hint && <span className="block text-xs text-dim">{def.hint}</span>}
              </label>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-dim">
            {defs.some((d) => d.secret) ? "Keys are encrypted (AES-256-GCM) and never shown again in full." : "Changes go live immediately."}
          </p>
          <SaveButton label="Save section" />
        </div>
      </form>
    </section>
  );
}
