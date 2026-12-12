"use client";
import { useState } from "react";
import { KeyRound, LogIn, LogOut, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import Pager, { usePaged } from "@/components/admin/Pager";

export type SecurityRow = { id: string; event: string; ok: boolean; ip: string; device: string; detail: string; when: string; ago: string };

const LABELS: Record<string, string> = {
  login_ok: "Signed in",
  login_password_ok: "Password OK, waiting for 2FA code",
  login_2fa_fail: "Wrong 2FA code",
  "2fa_enabled": "Two-factor turned on",
  passkey_added: "Passkey added",
  passkey_removed: "Passkey removed",
  "2fa_disabled": "Two-factor turned off",
  "2fa_disable_fail": "Failed to turn off 2FA",
  "2fa_codes_renewed": "New recovery codes",
  "2fa_codes_fail": "Wrong code (recovery codes)",
  login_fail: "Wrong password",
  login_locked: "Sign-in blocked (too many tries)",
  logout: "Signed out",
  password_changed: "Password changed",
  password_change_fail: "Password change refused (wrong current password)",
  password_change_locked: "Password change blocked (too many tries)",
};

const FILTERS = [
  { id: "all", label: "All", match: () => true },
  { id: "failed", label: "Failed and blocked", match: (r: SecurityRow) => !r.ok },
  { id: "signin", label: "Sign-ins", match: (r: SecurityRow) => r.event.startsWith("login") || r.event === "logout" },
  { id: "password", label: "Password", match: (r: SecurityRow) => r.event.startsWith("password") },
] as const;

function Icon({ r }: { r: SecurityRow }) {
  if (r.event === "logout") return <LogOut className="size-4 text-dim" />;
  if (r.event === "password_changed") return <KeyRound className="size-4 text-dim" />;
  if (r.event.endsWith("_locked")) return <ShieldX className="size-4 text-red-300" />;
  if (!r.ok) return <ShieldAlert className="size-4 text-amber-300" />;
  if (r.event === "login_ok") return <LogIn className="size-4 text-ok" />;
  return <ShieldCheck className="size-4 text-ok" />;
}

/** Recent sign-in and password events (last 30 days), filterable. */
export default function SecurityEvents({ rows }: { rows: SecurityRow[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const match = FILTERS.find((f) => f.id === filter)!.match;
  const shown = rows.filter(match);
  const paged = usePaged(shown, 15, filter);

  return (
    <div>
      <div role="group" aria-label="Filter events" className="mb-3 flex flex-wrap gap-2 text-sm">
        {FILTERS.map((f) => {
          const n = rows.filter(f.match).length;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-md border px-2.5 py-1.5 text-xs transition ${filter === f.id ? "border-transparent bg-ink-3 text-paper" : "border-transparent text-dim hover:text-paper"}`}
            >
              {f.label} <span className="tabular-nums opacity-70">{n}</span>
            </button>
          );
        })}
      </div>
      {shown.length ? (
        <div className="-mx-5 relative overflow-x-auto sm:mx-0">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="text-xs text-dim">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 pl-5 font-normal sm:pl-0">Event</th>
                <th className="px-3 py-2 font-normal">IP address</th>
                <th className="px-3 py-2 font-normal">Device</th>
                <th className="py-2 pr-5 pl-3 text-right font-normal sm:pr-0">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paged.rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-3 pl-5 sm:pl-0">
                    <span className="flex items-center gap-2.5">
                      <Icon r={r} />
                      <span>
                        {LABELS[r.event] ?? r.event}
                        {r.detail && <span className="block text-xs text-dim">{r.detail}</span>}
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-dim tabular-nums">{r.ip}</td>
                  <td className="px-3 py-2.5 text-xs text-dim">{r.device || "–"}</td>
                  <td className="py-2.5 pr-5 pl-3 text-right text-xs whitespace-nowrap text-dim sm:pr-0" title={r.when}>
                    {r.ago}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-dim">No events of this kind in the last 30 days.</p>
      )}
      <Pager {...paged.pager} label="Security event pages" className="border-t border-line pt-4" />
    </div>
  );
}
