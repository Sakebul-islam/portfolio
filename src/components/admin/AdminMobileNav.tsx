"use client";
import { useState } from "react";
import Link from "next/link";
import { ExternalLink, LogOut, Menu, X } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import AdminNav from "@/components/admin/AdminNav";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { logout } from "@/app/admin/actions";

/**
 * Mobile admin bar: logo + hamburger. The button opens the full desktop sidebar (every section, View site,
 * Sign out) in a drawer from the left; picking a page closes it.
 */
export default function AdminMobileNav({ unread = 0 }: { unread?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-ink-2/95 px-4 py-3 backdrop-blur md:hidden">
      <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
        <LogoMark className="size-8 shrink-0" />
        <span className="truncate text-sm font-medium">
          Admin <span className="text-dim">· sakebul</span>
        </span>
      </Link>

      <Drawer open={open} onOpenChange={setOpen} swipeDirection="left">
        <DrawerTrigger
          aria-label="Open the admin menu"
          className="relative grid size-10 place-items-center rounded-lg border border-line text-paper transition hover:border-volt/50"
        >
          <Menu className="size-5" />
          {unread > 0 && <span aria-hidden className="absolute -top-1 -right-1 size-2.5 rounded-full bg-volt ring-2 ring-ink-2" />}
        </DrawerTrigger>
        <DrawerContent className="w-[min(18rem,85vw)] border-line bg-ink-2 text-paper [--drawer-content-width:min(18rem,85vw)] [--drawer-bleed-background:var(--color-ink-2)]">
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between px-5 py-4">
              <div className="flex items-center gap-2.5">
                <LogoMark className="size-8" />
                <div>
                  <DrawerTitle className="text-sm font-medium text-paper">
                    Admin <span className="text-dim">· sakebul</span>
                  </DrawerTitle>
                  <DrawerDescription className="sr-only">Admin sections, view site and sign out</DrawerDescription>
                </div>
              </div>
              <DrawerClose aria-label="Close the menu" className="grid size-9 place-items-center rounded-lg text-dim hover:bg-ink-3 hover:text-paper">
                <X className="size-4" />
              </DrawerClose>
            </div>

            <AdminNav unread={unread} onNavigate={() => setOpen(false)} />

            <div className="space-y-1 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Link
                href="/"
                target="_blank"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-dim hover:bg-ink-3 hover:text-paper"
              >
                <ExternalLink className="size-4" /> View site
              </Link>
              <form action={logout}>
                <button className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-dim hover:bg-red-400/10 hover:text-red-300">
                  <LogOut className="size-4" /> Sign out
                </button>
              </form>
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </header>
  );
}
