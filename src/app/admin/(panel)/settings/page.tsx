import { connection } from "next/server";
import { Lock } from "lucide-react";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import SettingsSection, { type AdminSettingValue } from "@/components/admin/SettingsSection";
import { GROUPS, SETTINGS } from "@/lib/settings-registry";
import { settingsForAdmin } from "@/lib/settings";
import SettingsTabs from "@/components/admin/SettingsTabs";

import { requireAdmin } from "@/lib/auth";
const ENV_ONLY = [
  ["DATABASE_URL", "The site needs it to reach the database where settings live."],
  ["ADMIN_PASSWORD / ADMIN_PASSWORD_HASH", "First-time login only — once you change the password in the admin, that one is used instead."],
  ["ADMIN_SECRET", "Signs login sessions (and the auto-blog scheduler). Changing it signs out everywhere."],
  ["SETTINGS_ENCRYPTION_KEY", "Encrypts the API keys saved below."],
  ["ADMIN_2FA_OFF", "Emergency only: set to 1 to skip the two-factor code at sign-in if you lose your phone AND your recovery codes. Remove it afterwards."],
];

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function SettingsPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Settings" /><NoDb /></>);
  const rows = await settingsForAdmin();
  const values = Object.fromEntries(rows.map((r) => [r.key, r])) as Record<string, AdminSettingValue>;

  return (
    <>
      <PageHead title="Settings" />
      <SettingsTabs
        tabs={[
          ...GROUPS.map((g) => ({
            id: g.id,
            label: g.title.replace(/ \(.+\)/, ""),
            content: (
              <SettingsSection
                id={g.id}
                title={g.title}
                description={g.description}
                defs={SETTINGS.filter((d) => d.group === g.id)}
                values={values}
                testable={g.id === "ai" || g.id === "email" || g.id === "media"}
              />
            ),
          })),
          {
            id: "env-only",
            label: "Server-only",
            content: (
              <section className="rounded-xl border border-line bg-ink-2 p-5">
                <h2 className="flex items-center gap-2 font-medium">
                  <Lock className="size-4 text-volt" /> Server-only (set in .env.local / your host)
                </h2>
                <p className="mt-1 text-sm text-dim">
                  These can&apos;t be edited here on purpose — the site needs them before it can read settings or verify you.
                </p>
                <ul className="mt-4 divide-y divide-line text-sm">
                  {ENV_ONLY.map(([k, why]) => (
                    <li key={k} className="flex flex-wrap justify-between gap-2 py-2.5">
                      <code className="text-paper">{k}</code>
                      <span className="text-dim">{why}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ),
          },
        ]}
      />
    </>
  );
}
