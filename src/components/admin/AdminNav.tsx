"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  BotMessageSquare,
  BrainCircuit,
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  Clock,
  Database,
  DatabaseBackup,
  FolderKanban,
  FolderOpen,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  Mail,
  NotebookPen,
  Send,
  Settings,
  Star,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon };

const groups: { title?: string; items: Item[] }[] = [
  {
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/admin/monitor", label: "Monitor", icon: Activity },
      { href: "/admin/today", label: "Today", icon: Clock },
    ],
  },
  {
    title: "Content",
    items: [
      { href: "/admin/posts", label: "Blog posts", icon: NotebookPen },
      { href: "/admin/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/admin/autoblog", label: "Auto-blog", icon: CalendarClock },
      { href: "/admin/seo", label: "SEO Doctor", icon: Stethoscope },
      { href: "/admin/projects", label: "Projects", icon: FolderKanban },
      { href: "/admin/experience", label: "Experience", icon: BriefcaseBusiness },
      { href: "/admin/media", label: "Media", icon: FolderOpen },
    ],
  },
  {
    title: "People",
    items: [
      { href: "/admin/messages", label: "Inbox", icon: Inbox },
      { href: "/admin/compose", label: "Send email", icon: Send },
      { href: "/admin/leads", label: "Leads", icon: KanbanSquare },
      { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
      { href: "/admin/testimonials", label: "Testimonials", icon: Star },
    ],
  },
  {
    title: "Site",
    items: [
      { href: "/admin/knowledge", label: "AI knowledge", icon: BrainCircuit },
      { href: "/admin/ai-insights", label: "AI insights", icon: BotMessageSquare },
      { href: "/admin/neon", label: "Neon database", icon: Database },
      { href: "/admin/backups", label: "Backups", icon: DatabaseBackup },
      { href: "/admin/settings", label: "Settings", icon: Settings },
    ],
  },
];

/**
 * Sidebar grouped into sections, with the current page highlighted. The same list is used in the desktop
 * sidebar and inside the mobile drawer (onNavigate closes the drawer).
 */
export default function AdminNav({ unread = 0, onNavigate }: { unread?: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav aria-label="Admin" className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-3 pb-2 [scrollbar-width:thin]">
      {groups.map((g, i) => (
        <div key={g.title ?? "main"} className={`flex flex-col gap-px ${i ? "mt-3" : ""}`}>
          {g.title && <p className="px-2.5 pb-1 text-xs text-dim/75">{g.title}</p>}
          {g.items.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                onClick={onNavigate}
                className={`flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors md:h-[30px] ${
                  active ? "bg-ink-3 text-paper" : "text-dim hover:bg-ink-3/60 hover:text-paper"
                }`}
              >
                <Icon aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
                <span className="min-w-0 truncate">{label}</span>
                {href === "/admin/messages" && unread > 0 && (
                  <span className="ml-auto shrink-0 text-xs font-medium text-volt tabular-nums" aria-label={`${unread} unread`}>
                    {unread}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
