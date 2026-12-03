"use client";
import Image from "next/image";
import { canOptimize } from "@/lib/images";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Eye, Lightbulb } from "lucide-react";
import { SiGithub } from "react-icons/si";
import type { Project, ProjectKind } from "@/lib/data";
import { loadWorkPage } from "@/app/(site)/work/actions";
import { Reveal, SectionHead } from "./Reveal";
import { AskAboutButton } from "./ContactDrawer";

/** "Learned **X**" → text with the starred part bold (no HTML is parsed). */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
        i % 2 ? (
          <strong key={i} className="font-semibold text-paper">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}

const isThemeForest = (url: string) => /^https:\/\/(www\.)?themeforest\.net\//.test(url);

function ProjectCard({
  p,
  i,
  total,
  Heading,
  showcase = false,
}: {
  p: Project;
  i: number;
  total: number;
  Heading: "h2" | "h3";
  /** Scroll-linked product reveal (the /work page): the screenshot tilts up, scales in and unmasks as it enters. */
  showcase?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], ["-6%", "6%"]);

  // Showcase: 0 when the screenshot's top reaches the bottom of the screen, 1 once it's 35% from the top.
  const shotRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const on = showcase && !reduce;
  const { scrollYProgress: enter } = useScroll({ target: shotRef, offset: ["start end", "start 0.35"] });
  const t = useSpring(enter, { stiffness: 120, damping: 26, mass: 0.4 });
  const tilt = useTransform(t, [0, 1], [i % 2 ? -10 : 10, 0]);
  const rotateX = useTransform(t, [0, 1], [22, 0]);
  const scale = useTransform(t, [0, 1], [0.84, 1]);
  const lift = useTransform(t, [0, 1], [90, 0]);
  const fade = useTransform(t, [0, 0.5], [0.25, 1]);
  const mask = useTransform(t, [0, 1], ["inset(10% 8% 10% 8% round 28px)", "inset(0% 0% 0% 0% round 28px)"]);
  const zoom = useTransform(t, [0, 1], [1.18, 1]);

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

  // The screenshot opens the live demo when there is one (e.g. a ThemeForest live preview), else the live site.
  const shotHref = p.preview || p.live;
  const liveLabel = isThemeForest(p.live) ? "View on ThemeForest" : "Live site";

  return (
    <Reveal>
      <article ref={ref} id={p.slug} className="group grid scroll-mt-28 gap-8 lg:grid-cols-12 lg:gap-10">
        <motion.div
          ref={shotRef}
          style={on ? { rotateX, rotateY: tilt, scale, y: lift, opacity: fade, clipPath: mask, transformPerspective: 1400 } : undefined}
          // Desktop: the screenshot sticks under the header while the (usually taller) write-up scrolls past,
          // then leaves with the end of its card, so the next project slides in. /work (showcase) also has a
          // sticky filter bar ending ~142px down, so the screenshot pins just below it there.
          className={`lg:sticky ${showcase ? "lg:top-[9.75rem]" : "lg:top-24"} lg:col-span-8 lg:self-start ${i % 2 ? "lg:order-2" : ""} ${on ? "will-change-transform" : ""}`}
        >
        <a
          href={shotHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${p.title} ${p.preview ? "live preview" : "live site"} (opens in a new tab)`}
          ref={linkRef}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            place(e.clientX, e.clientY, true);
            setHover(true);
          }}
          onPointerMove={(e) => e.pointerType === "mouse" && place(e.clientX, e.clientY)}
          onPointerLeave={() => setHover(false)}
          className="group/img relative block overflow-hidden lg:cursor-none rounded-[1.75rem] border border-line bg-ink-2"
        >
          <div
            className="absolute inset-0 opacity-30 transition-opacity duration-700 group-hover/img:opacity-60"
            style={{ background: `radial-gradient(70% 60% at 50% 100%, ${p.accent}55, transparent 70%)` }}
          />
          <div className="relative aspect-[16/10] overflow-hidden">
            <motion.div style={on ? { y: imgY, scale: zoom } : { y: imgY }} className="absolute inset-[-6%]">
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
                    {p.preview ? "Live preview" : "View live"} <ArrowUpRight className="size-4" />
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </a>
        </motion.div>

        <div className={`flex flex-col lg:col-span-4 ${i % 2 ? "lg:order-1" : ""}`}>
          <div className="flex items-center justify-between border-b border-line pb-4">
            <span className="label">{String(i + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
            <span className="flex items-center gap-2">
              {(p.sales ?? 0) > 0 && (
                <span className="rounded-full border border-volt/30 bg-volt/10 px-2 py-0.5 font-mono text-[0.7rem] text-volt" title="Sales on ThemeForest">
                  {p.sales} sales
                </span>
              )}
              <span className="label">{p.role}</span>
            </span>
          </div>
          <Heading className="mt-6 text-5xl font-medium tracking-tight sm:text-6xl">
            <Link href={`/work/${p.slug}`} className="transition-colors hover:text-volt">
              {p.title}
            </Link>
          </Heading>
          <p className="accent-text mt-3 text-lg leading-snug font-medium tracking-tight sm:text-xl" style={{ "--accent": p.accent } as React.CSSProperties}>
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
          {!!p.learned?.length && (
            <div className="mt-6 rounded-xl border border-line bg-paper/[0.03] p-4">
              <p className="label inline-flex items-center gap-2">
                <Lightbulb aria-hidden className="size-3.5" style={{ color: p.accent }} /> What I learned
              </p>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-paper/80">
                {p.learned.slice(0, 2).map((l) => (
                  <li key={l} className="flex gap-3">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-paper/40" />
                    <span>
                      <Rich text={l} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-1.5">
            {p.stack.map((s) => (
              <span key={s} className="rounded-full border border-line px-2.5 py-1 text-xs font-medium text-paper/80">
                {s}
              </span>
            ))}
          </div>
          <div className="mt-auto flex flex-wrap gap-2 pt-8">
            <Link
              href={`/work/${p.slug}`}
              aria-label={p.hasCaseStudy ? `Read the ${p.title} case study` : `View ${p.title} details`}
              className="btn btn-primary h-10 rounded-full px-5 text-sm"
            >
              {p.hasCaseStudy ? "Read case study" : "View details"} <ArrowRight aria-hidden className="size-4" />
            </Link>
            {p.live && (
              <a
                href={p.live}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${liveLabel}: ${p.title} (opens in a new tab)`}
                className="btn btn-ghost h-10 rounded-full px-4 text-sm"
              >
                {liveLabel} <ArrowUpRight className="size-4" />
              </a>
            )}
            {p.preview && (
              <a
                href={p.preview}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Live preview of ${p.title} (opens in a new tab)`}
                className="btn btn-ghost h-10 rounded-full px-4 text-sm"
              >
                <Eye aria-hidden className="size-4" /> Live preview
              </a>
            )}
            {p.client && (
              <a
                href={p.client}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${p.title} client code on GitHub (opens in a new tab)`}
                className="btn btn-ghost h-10 rounded-full px-4 text-sm"
              >
                <SiGithub aria-hidden className="size-4" /> Client
              </a>
            )}
            {p.server && (
              <a
                href={p.server}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${p.title} server code on GitHub (opens in a new tab)`}
                className="btn btn-ghost h-10 rounded-full px-4 text-sm"
              >
                <SiGithub aria-hidden className="size-4" /> Server
              </a>
            )}
            {/* /work has the contact sidebar (ContactDrawer) mounted; the home page has its own contact section. */}
            {showcase && <AskAboutButton project={`${p.title} (${p.role})`} />}
          </div>
        </div>
      </article>
    </Reveal>
  );
}

const FILTERS: { key: "all" | ProjectKind; label: string }[] = [
  { key: "all", label: "All" },
  { key: "fullstack", label: "Full stack" },
  { key: "nextjs", label: "Next.js" },
  { key: "html", label: "HTML" },
];

type Filter = "all" | ProjectKind;

/**
 * The /work list: a category filter plus infinite scroll. The server renders the first batch; each time the
 * reader nears the end, the next batch is fetched from the server (loadWorkPage), so cards and screenshots
 * never all load at once. (Search engines still get every project from the page's JSON-LD.)
 */
export function ProjectList({ initial, counts }: { initial: Project[]; counts: Record<Filter, number> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [items, setItems] = useState<Project[]>(initial);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const req = useRef(0); // bumps on every filter change, so a late answer for the old filter is dropped
  // The server's own count wins once a batch arrives (the page's counts can be a cached snapshot).
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const total = serverTotal ?? counts[filter];
  const done = exhausted || items.length >= total;

  const load = useCallback(
    async (f: Filter, offset: number, replace = false) => {
      if (busy.current) return;
      busy.current = true;
      const id = req.current;
      setLoading(true);
      setFailed(false);
      try {
        const page = await loadWorkPage(f, offset);
        if (id !== req.current) return;
        setServerTotal(page.total);
        if (page.items.length === 0 || offset + page.items.length >= page.total) setExhausted(true);
        setItems((cur) => (replace ? page.items : [...cur, ...page.items.filter((p) => !cur.some((c) => c.slug === p.slug))]));
      } catch {
        if (id === req.current) setFailed(true);
      } finally {
        if (id === req.current) {
          busy.current = false;
          setLoading(false);
        }
      }
    },
    [],
  );

  // Fetch the next batch when the sentinel comes within ~900px of the screen.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || done || failed) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && load(filter, items.length), { rootMargin: "900px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [filter, items.length, done, failed, load]);

  const pick = (f: Filter) => {
    if (f === filter) return;
    setFilter(f);
    req.current++;
    busy.current = false;
    setLoading(false);
    setFailed(false);
    setServerTotal(null);
    setExhausted(false);
    if (f === "all") setItems(initial);
    else {
      setItems([]);
      load(f, 0, true);
    }
    // Jump back to the start of the list when it's already scrolled past.
    if ((topRef.current?.getBoundingClientRect().top ?? 0) < 0) topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div ref={topRef} className="scroll-mt-20">
      <div className="sticky top-20 z-20 -mx-1 mb-16 flex justify-center px-1 sm:top-24">
        <div role="group" aria-label="Filter projects" className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-ink-2/80 p-1 backdrop-blur-md">
          {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0).map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => pick(f.key)}
                aria-pressed={active}
                className={`relative flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm transition-colors ${active ? "text-ink" : "text-dim hover:text-paper"}`}
              >
                {active && <motion.span layoutId="work-filter" className="absolute inset-0 rounded-full bg-paper" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative">{f.label}</span>
                <span className={`relative font-mono text-xs ${active ? "text-ink/70" : "text-dim"}`}>{counts[f.key]}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        Showing {items.length} of {total} project{total === 1 ? "" : "s"}
      </p>
      <div key={filter} className="space-y-28 sm:space-y-36">
        {items.map((p, i) => (
          <ProjectCard key={p.slug} p={p} i={i} total={total} Heading="h2" showcase />
        ))}
      </div>

      <div ref={sentinel} aria-hidden className="h-px" />
      {loading && (
        <div className="mt-28 grid gap-8 lg:grid-cols-12 lg:gap-10" aria-hidden>
          <div className="aspect-[16/10] animate-pulse rounded-[1.75rem] border border-line bg-ink-2 lg:col-span-8" />
          <div className="space-y-4 lg:col-span-4">
            <div className="h-4 w-1/3 animate-pulse rounded bg-ink-2" />
            <div className="h-12 w-2/3 animate-pulse rounded bg-ink-2" />
            <div className="h-20 animate-pulse rounded bg-ink-2" />
          </div>
        </div>
      )}
      {failed && (
        <div className="mt-20 text-center">
          <button type="button" onClick={() => load(filter, items.length)} className="btn btn-ghost h-10 rounded-full px-5 text-sm">
            Couldn&apos;t load more — try again
          </button>
        </div>
      )}
      {done && !loading && items.length > 0 && (
        <p className="mt-24 text-center font-mono text-sm text-dim">
          That&apos;s all {total} — {String(total).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </p>
      )}
    </div>
  );
}

/** Home page "Selected work": the admin-picked top projects plus a link to /work. */
export default function Work({ projects, total }: { projects: Project[]; total: number }) {
  return (
    <section id="work" className="mx-auto max-w-[1400px] px-5 py-8 md:py-10 sm:px-8">
      <SectionHead
        index="03"
        label="Selected work"
        title={[<span key="1">Things I&apos;ve</span>, <span key="2"><span className="serif">designed</span> &amp; shipped.</span>]}
        aside={<span className="font-mono text-6xl font-light text-dim">({String(projects.length).padStart(2, "0")})</span>}
      />
      <div className="space-y-28 sm:space-y-36">
        {projects.map((p, i) => (
          <ProjectCard key={p.slug} p={p} i={i} total={projects.length} Heading="h3" />
        ))}
      </div>
      <Reveal>
        <div className="mt-24 flex flex-col items-start justify-between gap-6 border-t border-line pt-10 sm:flex-row sm:items-center">
          <p className="max-w-xl text-dim text-pretty">
            {total > projects.length
              ? `${total} projects in all — web apps plus my HTML and Next.js templates on ThemeForest.`
              : "Web apps, templates and everything else I've shipped."}
          </p>
          <Link href="/work" className="btn btn-light h-12 rounded-full px-6">
            View all work <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
