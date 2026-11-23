"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { ArrowLeft, ArrowUpRight, BookOpen, BriefcaseBusiness, Home, Sparkles, UserRound } from "lucide-react";
import { LogoMark } from "./Logo";

type Suggestion = { slug: string; title: string; date: string };

const LINKS = [
  { href: "/", label: "Home", hint: "Start over", icon: Home },
  { href: "/work", label: "Work", hint: "Every project & template", icon: BriefcaseBusiness },
  { href: "/experience", label: "Experience", hint: "Where I've worked", icon: UserRound },
  { href: "/blog", label: "Blog", hint: "Notes & articles", icon: BookOpen },
];

/** Custom 404 — playful, on-brand, and always one click from somewhere useful. */
export default function NotFoundView({ posts }: { posts: Suggestion[] }) {
  const pathname = usePathname();
  const [typed, setTyped] = useState("");

  // Type out the request line like a terminal.
  useEffect(() => {
    const line = `GET ${pathname || "/"}`;
    let i = 0;
    const t = setInterval(() => {
      i++;
      setTyped(line.slice(0, i));
      if (i >= line.length) clearInterval(t);
    }, 38);
    return () => clearInterval(t);
  }, [pathname]);
  const done = typed.length >= `GET ${pathname || "/"}`.length;

  // The page underneath (site header/footer) must not scroll behind the 404 layer.
  useEffect(() => {
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, []);

  // Digits drift gently toward the pointer.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 18 });
  const sy = useSpring(my, { stiffness: 60, damping: 18 });
  const x4a = useTransform(sx, (v) => v * -18);
  const y4a = useTransform(sy, (v) => v * -12);
  const x0 = useTransform(sx, (v) => v * 10);
  const y0 = useTransform(sy, (v) => v * 10);
  const x4b = useTransform(sx, (v) => v * 22);
  const y4b = useTransform(sy, (v) => v * -14);

  return (
    <main
      onPointerMove={(e) => {
        mx.set(e.clientX / window.innerWidth - 0.5);
        my.set(e.clientY / window.innerHeight - 0.5);
      }}
      // Full-screen layer above the site header/footer/chat — the 404 stands on its own.
      data-lenis-prevent
      className="fixed inset-0 z-[200] isolate flex flex-col overflow-x-hidden overflow-y-auto bg-ink"
    >
      {/* backdrop: aurora + grid + grain */}
      <div aria-hidden className="cta-blob absolute -top-40 -left-32 -z-10 size-[34rem] rounded-full bg-volt/20 blur-[110px]" />
      <div aria-hidden className="cta-blob cta-blob-2 absolute -right-40 -bottom-48 -z-10 size-[38rem] rounded-full bg-iris/20 blur-[120px]" />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 opacity-[0.07]"
        style={{
          backgroundImage: "linear-gradient(var(--paper) 1px, transparent 1px), linear-gradient(90deg, var(--paper) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse at 50% 40%, #000 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse at 50% 40%, #000 30%, transparent 75%)",
        }}
      />
      <div aria-hidden className="grain pointer-events-none fixed inset-0 z-[90]" />

      <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col items-center justify-center px-5 pt-14 pb-16 text-center sm:px-8">
        {/* 4 0 4 */}
        <div aria-hidden className="relative flex select-none items-center justify-center gap-[1vw] leading-[0.8]">
          <motion.span style={{ x: x4a, y: y4a }} className="nf-digit">
            4
          </motion.span>
          <motion.span style={{ x: x0, y: y0 }} className="relative grid size-[clamp(6.5rem,20vw,16rem)] shrink-0 place-items-center">
            {/* glowing orbit "0" */}
            <span className="absolute inset-0 rounded-full border-[clamp(10px,2.2vw,22px)] border-paper/90 shadow-[0_0_80px_-10px_rgba(212,255,63,.45),inset_0_0_60px_-20px_rgba(212,255,63,.35)]" />
            <span className="nf-orbit absolute inset-[-14%] rounded-full border border-dashed border-volt/40">
              <span className="absolute top-1/2 -right-1.5 size-3 -translate-y-1/2 rounded-full bg-volt shadow-[0_0_18px_4px_rgba(212,255,63,.6)]" />
            </span>
            <span className="nf-float">
              <LogoMark className="size-[clamp(3rem,8.5vw,6.5rem)] drop-shadow-[0_0_30px_rgba(212,255,63,.45)]" />
            </span>
          </motion.span>
          <motion.span style={{ x: x4b, y: y4b }} className="nf-digit">
            4
          </motion.span>
        </div>

        {/* terminal line */}
        <div className="mt-10 inline-flex max-w-full items-center gap-2 overflow-hidden rounded-lg border border-line bg-ink-2/80 px-3.5 py-2 font-mono text-xs backdrop-blur sm:text-sm">
          <span className="text-volt">$</span>
          <span className="truncate text-paper/90">{typed}</span>
          {done ? (
            <span className="shrink-0 text-red-300">→ 404 Not Found</span>
          ) : (
            <span className="inline-block h-4 w-2 shrink-0 animate-pulse bg-volt/80" />
          )}
        </div>

        <p className="label mt-8">Error 404 · Page not found</p>
        <h1 className="mt-4 max-w-3xl text-[clamp(2rem,5vw,3.75rem)] leading-[1.02] font-medium tracking-[-0.035em] text-balance">
          This page wandered <span className="serif text-volt">off the grid.</span>
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-dim text-pretty">
          The link may be broken, or the page has moved. Let&apos;s get you back to something good.
        </p>

        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn btn-primary btn-magnetic h-12 rounded-full px-6">
            <ArrowLeft className="size-4" /> Back to home
          </Link>
          <Link href="/blog" className="btn btn-ghost h-12 rounded-full px-6">
            <BookOpen className="size-4 text-dim" /> Read the blog
          </Link>
          <Link href="/contact" className="btn btn-ghost h-12 rounded-full px-6 text-dim hover:text-paper">
            <Sparkles className="size-4" /> Report a broken link
          </Link>
        </div>

        {/* quick links */}
        <nav aria-label="Popular pages" className="mt-14 grid w-full max-w-4xl grid-cols-2 gap-3 md:grid-cols-4">
          {LINKS.map(({ href, label, hint, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group rounded-xl border border-line bg-ink-2/60 p-4 text-left backdrop-blur transition duration-300 hover:-translate-y-1 hover:border-volt/40 hover:bg-ink-2"
            >
              <span className="flex items-center justify-between">
                <Icon className="size-4 text-dim transition group-hover:text-volt" />
                <ArrowUpRight className="size-3.5 text-dim/60 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-volt" />
              </span>
              <span className="mt-4 block font-medium">{label}</span>
              <span className="mt-0.5 block text-xs text-dim">{hint}</span>
            </Link>
          ))}
        </nav>

        {/* latest articles */}
        {posts.length > 0 && (
          <div className="mt-12 w-full max-w-4xl text-left">
            <div className="mb-4 flex items-center gap-4">
              <p className="label shrink-0">Maybe you were looking for</p>
              <span className="h-px flex-1 bg-line" />
            </div>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-ink-2/50 backdrop-blur">
              {posts.map((p) => (
                <li key={p.slug}>
                  <Link href={`/blog/${p.slug}`} className="group flex items-center gap-4 px-4 py-3.5 transition hover:bg-ink-3/60">
                    <span className="hidden shrink-0 font-mono text-xs text-dim sm:block">{p.date}</span>
                    <span className="min-w-0 flex-1 truncate text-sm group-hover:text-volt">{p.title}</span>
                    <ArrowUpRight className="size-4 shrink-0 text-dim transition group-hover:text-volt" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </main>
  );
}
