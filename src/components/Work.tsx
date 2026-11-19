"use client";
import Image from "next/image";
import { canOptimize } from "@/lib/images";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { SiGithub } from "react-icons/si";
import type { Project } from "@/lib/data";
import { Reveal, SectionHead } from "./Reveal";

function ProjectCard({ p, i, total }: { p: Project; i: number; total: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], ["-6%", "6%"]);

  // Cursor-following "View live" bubble
  const linkRef = useRef<HTMLAnchorElement>(null);
  const last = useRef({ x: 0, y: 0 });
  const [hover, setHover] = useState(false);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 550, damping: 38, mass: 0.35 });
  const sy = useSpring(my, { stiffness: 550, damping: 38, mass: 0.35 });

  const place = (clientX: number, clientY: number, instant = false) => {
    const r = linkRef.current?.getBoundingClientRect();
    if (!r) return;
    last.current = { x: clientX, y: clientY };
    mx.set(clientX - r.left);
    my.set(clientY - r.top);
    if (instant) {
      sx.jump(clientX - r.left);
      sy.jump(clientY - r.top);
    }
  };

  // Keep the bubble under the pointer while the page scrolls beneath it.
  useEffect(() => {
    if (!hover) return;
    const onScroll = () => place(last.current.x, last.current.y);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover]);

  return (
    <Reveal>
      <article ref={ref} className="group grid gap-8 lg:grid-cols-12 lg:gap-10">
        <a
          href={p.live}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${p.title} live site`}
          ref={linkRef}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            place(e.clientX, e.clientY, true);
            setHover(true);
          }}
          onPointerMove={(e) => e.pointerType === "mouse" && place(e.clientX, e.clientY)}
          onPointerLeave={() => setHover(false)}
          className={`group/img relative block overflow-hidden lg:cursor-none rounded-[1.75rem] border border-line bg-ink-2 lg:col-span-8 ${
            i % 2 ? "lg:order-2" : ""
          }`}
        >
          <div
            className="absolute inset-0 opacity-30 transition-opacity duration-700 group-hover/img:opacity-60"
            style={{ background: `radial-gradient(70% 60% at 50% 100%, ${p.accent}55, transparent 70%)` }}
          />
          <div className="relative aspect-[16/10] overflow-hidden">
            <motion.div style={{ y: imgY }} className="absolute inset-[-6%]">
              <Image
                src={p.image}
                unoptimized={!canOptimize(p.image)}
                alt={`${p.title} — ${p.tag}`}
                fill
                sizes="(min-width: 1024px) 60vw, 100vw"
                className="object-contain p-6 transition-transform duration-[1.2s] ease-[cubic-bezier(.22,1,.36,1)] group-hover/img:scale-[1.04] sm:p-10"
              />
            </motion.div>
          </div>
          {/* Outer layer follows the pointer; inner layer centres and pops the pill. */}
          <motion.div
            aria-hidden
            style={{ x: sx, y: sy }}
            className="pointer-events-none absolute top-0 left-0 z-10 hidden lg:block"
          >
            <div className="-translate-x-1/2 -translate-y-1/2">
              <AnimatePresence>
                {hover && (
                  <motion.span
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 420, damping: 26 }}
                    className="flex items-center gap-1.5 rounded-full bg-volt px-4 py-2 text-sm font-medium whitespace-nowrap text-ink shadow-[0_10px_30px_-8px_rgba(212,255,63,.55)]"
                  >
                    View live <ArrowUpRight className="size-4" />
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </a>

        <div className={`flex flex-col lg:col-span-4 ${i % 2 ? "lg:order-1" : ""}`}>
          <div className="flex items-center justify-between border-b border-line pb-4">
            <span className="label">{String(i + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
            <span className="label">{p.role}</span>
          </div>
          <h3 className="mt-6 text-5xl font-medium tracking-tight sm:text-6xl">{p.title}</h3>
          <p className="serif mt-2 text-2xl" style={{ color: p.accent }}>
            {p.tag}
          </p>
          <p className="mt-5 leading-relaxed text-dim text-pretty">{p.desc}</p>
          <ul className="mt-6 space-y-2 text-sm">
            {p.features.map((f) => (
              <li key={f} className="flex gap-3">
                <span className="mt-2 size-1.5 shrink-0 rounded-full" style={{ background: p.accent }} />
                {f}
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-1.5">
            {p.stack.map((s) => (
              <span key={s} className="rounded-full border border-line px-2.5 py-1 font-mono text-[0.7rem] text-dim">
                {s}
              </span>
            ))}
          </div>
          <div className="mt-auto flex flex-wrap gap-2 pt-8">
            <a
              href={p.live}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Live site of ${p.title} (opens in a new tab)`}
              className="btn btn-light h-10 rounded-full px-5 text-sm"
            >
              Live site <ArrowUpRight className="size-4" />
            </a>
            <a
              href={p.client}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${p.title} client code on GitHub (opens in a new tab)`}
              className="btn btn-ghost h-10 rounded-full px-4 text-sm"
            >
              <SiGithub aria-hidden className="size-4" /> Client
            </a>
            <a
              href={p.server}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${p.title} server code on GitHub (opens in a new tab)`}
              className="btn btn-ghost h-10 rounded-full px-4 text-sm"
            >
              <SiGithub aria-hidden className="size-4" /> Server
            </a>
          </div>
        </div>
      </article>
    </Reveal>
  );
}

export default function Work({ projects }: { projects: Project[] }) {
  return (
    <section id="work" className="mx-auto max-w-[1400px] px-5 py-28 sm:px-8">
      <SectionHead
        index="01"
        label="Selected work"
        title={[<span key="1">Things I&apos;ve</span>, <span key="2"><span className="serif">designed</span> &amp; shipped.</span>]}
        aside={<span className="font-mono text-6xl font-light text-dim">({String(projects.length).padStart(2, "0")})</span>}
      />
      <div className="space-y-28 sm:space-y-36">
        {projects.map((p, i) => (
          <ProjectCard key={p.slug} p={p} i={i} total={projects.length} />
        ))}
      </div>
    </section>
  );
}
