import { connection } from "next/server";
import { Lock } from "lucide-react";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import SettingsSection, { type AdminSettingValue } from "@/components/admin/SettingsSection";
import { GROUPS, SETTINGS } from "@/lib/settings-registry";
import { settingsForAdmin } from "@/lib/settings";
import SettingsNav from "@/components/admin/SettingsNav";

const ENV_ONLY = [
  ["DATABASE_URL", "The site needs it to reach the database where settings live."],
  ["ADMIN_PASSWORD / ADMIN_PASSWORD_HASH", "Checked before you can open this page."],
  ["ADMIN_SECRET", "Signs your login session. Change it to sign out everywhere."],
  ["SETTINGS_ENCRYPTION_KEY", "Encrypts the API keys saved below."],
];

export default async function SettingsPage() {
  await connection(); // admin is always live data (request-time)
  if (!db) return (<><PageHead title="Settings" /><NoDb /></>);
  const rows = await settingsForAdmin();
  const values = Object.fromEntries(rows.map((r) => [r.key, r])) as Record<string, AdminSettingValue>;

  return (
    <>
      <PageHead title="Settings" />
      <div className="grid gap-6 xl:grid-cols-[200px_1fr]">
        <nav className="hidden xl:block">
          <SettingsNav
            items={[...GROUPS.map((g) => ({ id: g.id, label: g.title.replace(/ \(.+\)/, "") })), { id: "env-only", label: "Server-only" }]}
          />
        </nav>

        <div className="min-w-0 space-y-6">
          {GROUPS.map((g) => (
            <SettingsSection
              key={g.id}
              id={g.id}
              title={g.title}
              description={g.description}
              defs={SETTINGS.filter((d) => d.group === g.id)}
              values={values}
              testable={g.id === "ai" || g.id === "email" || g.id === "media"}
            />
          ))}

          <section id="env-only" className="rounded-xl border border-line bg-ink-2 p-5">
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
        </div>
      </div>
    </>
  );
}
