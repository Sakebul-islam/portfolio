import { Suspense } from "react";
import Link from "next/link";
import { after, connection } from "next/server";
import { markOwnerNetwork } from "@/lib/features/owner-network";
import { clientInfo } from "@/lib/security";
import { count, eq } from "drizzle-orm";
import { ExternalLink } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import AdminNav from "@/components/admin/AdminNav";
import AdminMobileNav from "@/components/admin/AdminMobileNav";
import { db, schema } from "@/db";
import { isAdmin, requireAdmin } from "@/lib/auth";
import { logout } from "../actions";
import RequestTime from "@/components/admin/RequestTime";
import AutoExclude from "@/components/admin/analytics/AutoExclude";
import { ConfirmHost } from "@/components/admin/confirm";

/** Admin pages always wait for live data (auth + database), so they opt out of instant-navigation validation. */
export const instant = false;

/** Auth check lives inside Suspense: it reads cookies, which is request-time data. */
async function Gate({ children }: { children: React.ReactNode }) {
  await connection(); // request-time: the session check reads cookies and the clock
  await requireAdmin();
  // The network you use the admin from stops counting in Analytics — every device on it (see owner-network).
  const { ip } = await clientInfo();
  after(() => markOwnerNetwork(ip).catch((err) => console.warn("[analytics] owner network not saved:", (err as Error).message)));
  return <>{children}</>;
}

async function unreadCount() {
  await connection();
  let unread = 0;
  if (db && (await isAdmin())) {
    try {
      [{ n: unread }] = await db.select({ n: count() }).from(schema.messages).where(eq(schema.messages.read, false));
    } catch {}
  }
  return unread;
}

/** Sidebar with the Inbox unread badge (streams in after the static shell). */
async function NavWithCount() {
  return <AdminNav unread={await unreadCount()} />;
}

/** Mobile: logo + hamburger that opens the same sidebar in a drawer. */
async function MobileNavWithCount() {
  return <AdminMobileNav unread={await unreadCount()} />;
}

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-admin className="flex min-h-svh flex-col md:flex-row">
      <Suspense fallback={<AdminMobileNav />}>
        <MobileNavWithCount />
      </Suspense>
      <aside className="hidden shrink-0 flex-col border-line bg-[#0f0f10] md:sticky md:top-0 md:flex md:h-svh md:w-56 md:border-r">
        <Link href="/admin" className="flex items-center gap-2.5 px-5 pt-4 pb-3">
          <LogoMark className="size-7" />
          <span className="text-sm font-medium">sakebul.com</span>
        </Link>
        <Suspense fallback={<AdminNav />}>
          <NavWithCount />
        </Suspense>
        <div className="mt-auto flex items-center gap-1 border-t border-line px-3 py-2 text-sm">
          <Link href="/" target="_blank" className="flex h-8 flex-1 items-center gap-2 rounded-md px-2.5 text-dim hover:bg-ink-3/60 hover:text-paper">
            <ExternalLink aria-hidden className="size-4" strokeWidth={1.75} /> View site
          </Link>
          <form action={logout}>
            <button className="flex h-8 items-center rounded-md px-2.5 text-dim hover:bg-ink-3/60 hover:text-paper">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-x-clip p-4 sm:p-6 lg:px-8 lg:py-7">
        {/* Admin is always request-time (auth + live data); this tells Cache Components so. */}
        <Suspense fallback={null}>
          <RequestTime />
        </Suspense>
        <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-ink-2" />}>
          <Gate>
            <AutoExclude />
            <ConfirmHost />
            <div className="max-w-[1480px]">{children}</div>
          </Gate>
        </Suspense>
      </main>
    </div>
  );
}
