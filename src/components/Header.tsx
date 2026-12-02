"use client";
import { Suspense, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, BriefcaseBusiness, FolderKanban, Handshake, House, Mail, Menu, NotebookPen, UserRound, X, type LucideIcon } from "lucide-react";
import { nav } from "@/lib/data";
import { useProfile } from "./SiteProvider";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";

/** Icon shown before each page name in the menu. */
const NAV_ICONS: Record<string, LucideIcon> = {
  "/#top": House,
  "/about": UserRound,
  "/work": FolderKanban,
  "/services": Handshake,
  "/experience": BriefcaseBusiness,
  "/blog": NotebookPen,
  "/contact": Mail,
};

/**
 * usePathname() is URL data. On routes with dynamic params (blog posts) Next.js builds one shared page
 * shell without the URL, so reading it outside <Suspense> breaks that shell — on a cold cache (a fresh
 * Netlify deploy) every post page then failed with a 500. The fallback is the same header, just without
 * the active-link highlight, which appears as soon as the URL is known.
 */
export default function Header() {
  return (
    <Suspense fallback={<HeaderView pathname={null} />}>
      <HeaderWithPath />
    </Suspense>
  );
}

function HeaderWithPath() {
  return <HeaderView pathname={usePathname()} />;
}

/** `pathname` is null while the URL isn't known yet (links then use their full "/#section" form). */
function HeaderView({ pathname }: { pathname: string | null }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const profile = useProfile();
  // On the homepage use plain "#section" links so smooth scrolling handles them.
  const link = (href: string) => (pathname === "/" && href.startsWith("/#") ? href.slice(1) : href);

  // Which homepage section is on screen (scroll-spy), for the active nav pill.
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    if (pathname !== "/") return;
    const ids = nav.filter((n) => n.href.startsWith("/#")).map((n) => n.href.slice(2));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setSection(e.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    const onTop = () => window.scrollY < 300 && setSection(null);
    window.addEventListener("scroll", onTop, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onTop);
    };
  }, [pathname]);
  const isActive = (href: string) =>
    href.startsWith("/#") ? pathname === "/" && section === href.slice(2) : pathname !== null && (pathname === href || pathname.startsWith(`${href}/`));

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${profile.features.timeTab ? "time-gutter" : ""} ${
          scrolled ? "border-b border-line bg-ink/75 backdrop-blur-xl" : "border-b border-transparent"
        }`}
      >
        <div className="mx-auto grid h-16 max-w-[1400px] grid-cols-2 items-center gap-3 px-5 sm:px-8 md:grid-cols-[auto_1fr_auto] xl:grid-cols-[1fr_auto_1fr]">
          <Link href={pathname === "/" ? "#top" : "/"} aria-label="Sakebul Islam — home" className="justify-self-start">
            <Logo />
          </Link>

          <nav className="hidden justify-center md:flex">
            {/* Neutral, near-opaque group (so the page's volt glow doesn't tint it); volt is only the active dot. */}
            <ul className="flex items-center gap-0.5 rounded-full border border-line bg-ink/85 p-1 backdrop-blur-xl">
              {nav.map((n) => {
                const active = isActive(n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={link(n.href)}
                      aria-current={active ? "page" : undefined}
                      className={`group/nav relative flex h-8 items-center gap-2 rounded-full px-2.5 text-sm xl:px-3.5 transition-colors duration-300 ${
                        active ? "bg-paper/[0.07] text-paper" : "text-dim hover:bg-paper/[0.04] hover:text-paper"
                      }`}
                    >
                      {(() => {
                        const Icon = NAV_ICONS[n.href];
                        return Icon ? <Icon aria-hidden className={`hidden size-4 shrink-0 transition-colors xl:block ${active ? "text-volt" : ""}`} /> : null;
                      })()}
                      {n.label}
                      {active && <span aria-hidden className="absolute bottom-[3px] left-1/2 size-1 -translate-x-1/2 rounded-full bg-volt" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex items-center justify-end gap-2 sm:gap-3">
            <ThemeToggle />
            <Link
              href="/contact"
              className="btn btn-light btn-magnetic hidden h-9 rounded-full px-4 text-sm sm:inline-flex md:hidden xl:inline-flex"
            >
              Let&apos;s talk <ArrowUpRight className="size-4" />
            </Link>
            <button
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              className="btn btn-ghost size-10 rounded-full md:hidden"
            >
              <Menu className="size-4" />
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[100] flex flex-col bg-ink p-5"
            initial={{ clipPath: "inset(0 0 100% 0)" }}
            animate={{ clipPath: "inset(0 0 0% 0)" }}
            exit={{ clipPath: "inset(0 0 100% 0)" }}
            transition={{ duration: 0.6, ease: [0.76, 0, 0.24, 1] }}
          >
            <div className="flex items-center justify-between">
              <Link href={pathname === "/" ? "#top" : "/"} onClick={() => setOpen(false)} aria-label="Sakebul Islam — home">
                <Logo />
              </Link>
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="btn btn-ghost size-10 rounded-full">
                <X className="size-4" />
              </button>
            </div>
            <ul className="mt-12 border-t border-line">
              {[{ label: "Home", href: "/#top" }, ...nav].map((n, i) => {
                const active = isActive(n.href);
                return (
                  <motion.li
                    key={n.href}
                    className="border-b border-line"
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.25 + i * 0.06 }}
                  >
                    <Link
                      onClick={() => setOpen(false)}
                      href={link(n.href)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-5 py-4 text-4xl font-medium tracking-tight transition-colors ${
                        active ? "text-paper" : "text-paper/55 hover:text-paper"
                      }`}
                    >
                      <span className="label w-6">0{i + 1}</span>
                      {(() => {
                        const Icon = NAV_ICONS[n.href];
                        return Icon ? <Icon aria-hidden className={`size-7 shrink-0 ${active ? "text-volt" : "text-paper/40"}`} /> : null;
                      })()}
                      {n.label}
                      {active && <span aria-hidden className="ml-auto size-2 rounded-full bg-volt" />}
                    </Link>
                  </motion.li>
                );
              })}
            </ul>
            <div className="mt-auto space-y-1 text-sm text-dim">
              <a href={`mailto:${profile.email}`} className="block text-paper">{profile.email}</a>
              <p>{profile.location}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
