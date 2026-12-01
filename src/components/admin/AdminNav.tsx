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

const groups: { title: string; items: Item[] }[] = [
  {
    title: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/admin/monitor", label: "Monitor", icon: Activity },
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
    title: "Audience",
    items: [
      { href: "/admin/messages", label: "Inbox", icon: Inbox },
      { href: "/admin/compose", label: "Send email", icon: Send },
      { href: "/admin/leads", label: "Leads", icon: KanbanSquare },
      { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
      { href: "/admin/testimonials", label: "Testimonials", icon: Star },
    ],
  },
  {
    title: "AI",
    items: [
      { href: "/admin/knowledge", label: "AI knowledge", icon: BrainCircuit },
      { href: "/admin/ai-insights", label: "AI insights", icon: BotMessageSquare },
    ],
  },
  {
    title: "System",
    items: [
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
      {groups.map((g) => (
        <div key={g.title} className="mb-3 flex flex-col">
          <p className="px-3 pt-1 pb-1.5 font-mono text-[10px] tracking-[0.14em] text-dim/70 uppercase">{g.title}</p>
          {g.items.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                onClick={onNavigate}
                className={`relative flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition ${
                  active ? "bg-volt/10 font-medium text-paper" : "text-dim hover:bg-ink-3 hover:text-paper"
                }`}
              >
                {active && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-volt" />}
                <Icon className={`size-4 shrink-0 ${active ? "text-volt" : ""}`} />
                <span className="min-w-0 truncate">{label}</span>
                {href === "/admin/messages" && unread > 0 && (
                  <span className="ml-auto shrink-0 rounded-full bg-volt px-1.5 py-px font-mono text-[0.65rem] font-semibold text-ink">{unread}</span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
