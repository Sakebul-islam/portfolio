import { connection } from "next/server";
import type { Metadata } from "next";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import SecurityPanel from "@/components/admin/SecurityPanel";
import TwoFactorPanel from "@/components/admin/TwoFactorPanel";
import PasskeysPanel from "@/components/admin/PasskeysPanel";
import { passwordInfo, requireAdmin } from "@/lib/auth";
import { twoFactorStatus } from "@/lib/two-factor";
import { listPasskeys } from "@/lib/passkeys";

/**
 * Password change. Deliberately NOT linked from anywhere (nav, settings, sitemap) —
 * open it by typing /admin/admin-secure while signed in. Strangers get a plain 404.
 */
export const metadata: Metadata = { title: "Security", robots: { index: false, follow: false } };

// Admin data is always live, so this route renders per request (no instant-navigation shell).
export const instant = false;

export default async function AdminSecurePage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection();
  if (!db) return (<><PageHead title="Security" /><NoDb /></>);
  const [info, tfa, passkeys] = await Promise.all([passwordInfo(), twoFactorStatus(), listPasskeys()]);
  return (
    <>
      <PageHead title="Security" />
      <div className="max-w-5xl space-y-6">
        <PasskeysPanel passkeys={passkeys} />
        <TwoFactorPanel status={tfa} />
        <SecurityPanel info={info} />
      </div>
    </>
  );
}
