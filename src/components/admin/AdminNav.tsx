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

/** Sidebar grouped into sections, with the current page highlighted. */
export default function AdminNav({ unread = 0 }: { unread?: number }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:min-h-0 md:flex-1 md:flex-col md:gap-0 md:overflow-x-visible md:overflow-y-auto md:pb-2 [scrollbar-width:thin]">
      {groups.map((g) => (
        <div key={g.title} className="flex shrink-0 gap-1 md:mb-3 md:flex-col">
          <p className="hidden px-3 pt-1 pb-1.5 font-mono text-[10px] tracking-[0.14em] text-dim/70 uppercase md:block">{g.title}</p>
          {g.items.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition ${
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
        </div>
      ))}
    </nav>
  );
}
