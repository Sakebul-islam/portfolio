"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { nav } from "@/lib/data";
import { useProfile } from "./SiteProvider";
import Logo, { LogoMark } from "./Logo";

export default function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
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
    href.startsWith("/#") ? pathname === "/" && section === href.slice(2) : pathname === href || pathname.startsWith(`${href}/`);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
          scrolled ? "border-b border-line bg-ink/75 backdrop-blur-xl" : "border-b border-transparent"
        }`}
      >
        <div className="mx-auto grid h-16 max-w-[1400px] grid-cols-2 items-center px-5 sm:px-8 md:grid-cols-3">
          <a href={pathname === "/" ? "#top" : "/"} aria-label="Sakebul Islam — home" className="justify-self-start">
            <Logo />
          </a>

          <nav className="hidden justify-center md:flex">
            <ul className="flex items-center gap-1 rounded-full border border-line bg-ink-2/70 p-1 backdrop-blur">
              {nav.map((n) => (
                <li key={n.href}>
                  <a
                    href={link(n.href)}
                    aria-current={isActive(n.href) ? "page" : undefined}
                    className={`block rounded-full px-4 py-1.5 text-sm transition ${
                      isActive(n.href) ? "bg-paper font-medium text-ink" : "text-dim hover:bg-ink-3 hover:text-paper"
                    }`}
                  >
                    {n.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center justify-end gap-4">
            <a
              href="/contact"
              className="hidden items-center gap-1.5 rounded-full bg-paper px-4 py-2 text-sm font-medium text-ink transition hover:bg-volt sm:inline-flex"
            >
              Let&apos;s talk <ArrowUpRight className="size-4" />
            </a>
            <button
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              className="grid size-10 place-items-center rounded-full border border-line md:hidden"
            >
              <Menu className="size-4" />
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[70] flex flex-col bg-ink p-5"
            initial={{ clipPath: "inset(0 0 100% 0)" }}
            animate={{ clipPath: "inset(0 0 0% 0)" }}
            exit={{ clipPath: "inset(0 0 100% 0)" }}
            transition={{ duration: 0.6, ease: [0.76, 0, 0.24, 1] }}
          >
            <div className="flex items-center justify-between">
              <LogoMark className="size-9" />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="grid size-10 place-items-center rounded-full border border-line">
                <X className="size-4" />
              </button>
            </div>
            <ul className="mt-16 space-y-2">
              {[{ label: "Home", href: "/#top" }, ...nav].map((n, i) => (
                <motion.li
                  key={n.href}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.25 + i * 0.06 }}
                >
                  <a
                    onClick={() => setOpen(false)}
                    href={link(n.href)}
                    aria-current={isActive(n.href) ? "page" : undefined}
                    className={`flex items-baseline gap-4 text-5xl font-medium tracking-tight ${isActive(n.href) ? "text-volt" : ""}`}
                  >
                    <span className="label">0{i + 1}</span>
                    {n.label}
                  </a>
                </motion.li>
              ))}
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
