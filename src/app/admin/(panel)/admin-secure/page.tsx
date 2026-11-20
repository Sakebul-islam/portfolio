import { connection } from "next/server";
import type { Metadata } from "next";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import SecurityPanel from "@/components/admin/SecurityPanel";
import { passwordInfo, requireAdmin } from "@/lib/auth";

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
  const info = await passwordInfo();
  return (
    <>
      <PageHead title="Security" />
      <div className="max-w-5xl">
        <SecurityPanel info={info} />
      </div>
    </>
  );
}
