"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrainCircuit, BriefcaseBusiness, CalendarClock, FolderKanban, Inbox, LayoutDashboard, NotebookPen, Settings } from "lucide-react";

const links = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/messages", label: "Inbox", icon: Inbox },
  { href: "/admin/posts", label: "Blog posts", icon: NotebookPen },
  { href: "/admin/autoblog", label: "Auto-blog", icon: CalendarClock },
  { href: "/admin/projects", label: "Projects", icon: FolderKanban },
  { href: "/admin/experience", label: "Experience", icon: BriefcaseBusiness },
  { href: "/admin/knowledge", label: "AI knowledge", icon: BrainCircuit },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

/** Sidebar links with the current page highlighted. */
export default function AdminNav({ unread = 0 }: { unread?: number }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
      {links.map(({ href, label, icon: Icon }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`relative flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
              active ? "bg-volt/10 font-medium text-paper" : "text-dim hover:bg-ink-3 hover:text-paper"
            }`}
          >
            {active && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-volt max-md:hidden" />}
            <Icon className={`size-4 ${active ? "text-volt" : ""}`} />
            {label}
            {href === "/admin/messages" && unread > 0 && (
              <span className="ml-auto rounded-full bg-volt px-1.5 py-px font-mono text-[0.65rem] font-semibold text-ink">{unread}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
