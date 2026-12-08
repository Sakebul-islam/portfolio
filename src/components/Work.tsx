"use client";
import Image from "next/image";
import { canOptimize } from "@/lib/images";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, MessageSquareText } from "lucide-react";
import { SiGithub } from "react-icons/si";
import type { Project, ProjectKind } from "@/lib/data";
import { loadWorkPage } from "@/app/(site)/work/actions";
import { Reveal, SectionHead } from "./Reveal";
import { openContactDrawer } from "./ContactDrawer";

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

/** "https://www.example.com/path" → "example.com" (shown under the screenshot). */
function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Secondary card actions: real buttons (lift on hover, press, shine sweep), quieter than the primary one. */
const secondaryBtn = "btn btn-ghost h-10 gap-1.5 rounded-md px-4 text-sm";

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
  /** The /work page: the screenshot eases up as it enters, and the card offers "Ask about this". */
  showcase?: boolean;
}) {
  // Showcase: a short, quiet rise as the screenshot enters (nothing on reduced motion).
  const shotRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const on = showcase && !reduce;
  const { scrollYProgress: enter } = useScroll({ target: shotRef, offset: ["start end", "start 0.6"] });
  const lift = useTransform(enter, [0, 1], [40, 0]);
  const fade = useTransform(enter, [0, 1], [0.4, 1]);

  // The screenshot opens the live demo when there is one (e.g. a ThemeForest live preview), else the live site.
  const shotHref = p.preview || p.live;
  const liveLabel = isThemeForest(p.live) ? "ThemeForest" : "Live site";
  const shotHost = host(shotHref);
  const lesson = p.learned?.[0];

  return (
    <Reveal>
      <article id={p.slug} className="grid scroll-mt-28 gap-8 border-t border-line pt-8 lg:grid-cols-12 lg:gap-12 lg:pt-10">
        <motion.div
          ref={shotRef}
          style={on ? { y: lift, opacity: fade } : undefined}
          // Desktop: the screenshot sticks under the header while the (usually taller) write-up scrolls past.
          // /work (showcase) also has a sticky filter bar ending ~142px down, so it pins just below that there.
          className={`lg:sticky ${showcase ? "lg:top-[9.75rem]" : "lg:top-24"} lg:col-span-7 lg:self-start ${i % 2 ? "lg:order-2" : ""}`}
        >
          <a
            href={shotHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${p.title} ${p.preview ? "live preview" : "live site"} (opens in a new tab)`}
            className="group/img block"
          >
            <div className="relative aspect-[16/10] overflow-hidden rounded-md border border-line bg-ink-2">
              <Image
                src={p.image}
                unoptimized={!canOptimize(p.image)}
                alt={`${p.title} — ${p.tag}`}
                fill
                sizes="(min-width: 1024px) 55vw, 100vw"
                className="object-contain p-4 transition-transform duration-700 ease-out group-hover/img:scale-[1.015] sm:p-6"
              />
            </div>
            {shotHost && (
              <span className="mt-3 flex items-center justify-end gap-1 text-sm text-dim transition-colors group-hover/img:text-paper">
                {shotHost} <ArrowUpRight aria-hidden className="size-4" />
              </span>
            )}
          </a>
        </motion.div>

        <div className={`flex flex-col lg:col-span-5 ${i % 2 ? "lg:order-1" : ""}`}>
          <p className="text-sm text-dim">
            Project {i + 1} of {total}
            <span aria-hidden className="mx-2 text-line">|</span>
            {p.role}
            {(p.sales ?? 0) > 0 && (
              <>
                <span aria-hidden className="mx-2 text-line">|</span>
                <span title="Sales on ThemeForest">{p.sales} sales</span>
              </>
            )}
          </p>
          <Heading className="mt-4 text-4xl font-medium tracking-tight sm:text-5xl">
            <Link href={`/work/${p.slug}`} className="transition-colors hover:text-volt">
              {p.title}
            </Link>
          </Heading>
          <p className="mt-2 text-lg leading-snug font-medium text-paper/75">{p.tag}</p>
          <p className="mt-5 leading-relaxed text-dim text-pretty">{p.desc}</p>

          {!!p.features.length && (
            <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
              {p.features.map((f) => (
                <li key={f} className="py-2.5 text-paper/85">
                  {f}
                </li>
              ))}
            </ul>
          )}

          {lesson && (
            <figure className="mt-6 border-l-2 pl-4" style={{ borderColor: p.accent }}>
              <figcaption className="text-sm font-semibold text-paper">What I learned</figcaption>
              <blockquote className="mt-1 text-sm leading-relaxed text-dim">
                <Rich text={lesson} />
              </blockquote>
            </figure>
          )}

          <p className="mt-6 text-sm leading-relaxed text-dim">
            <span className="font-semibold text-paper">Built with </span>
            {p.stack.join(", ")}
          </p>

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-8">
            <Link
              href={`/work/${p.slug}`}
              aria-label={p.hasCaseStudy ? `Read the ${p.title} case study` : `View ${p.title} details`}
              className="btn btn-primary h-10 rounded-md px-4 text-sm"
            >
              {p.hasCaseStudy ? "Read case study" : "View details"} <ArrowRight aria-hidden className="size-4" />
            </Link>
            {p.live && (
              <a href={p.live} target="_blank" rel="noopener noreferrer" aria-label={`${liveLabel}: ${p.title} (opens in a new tab)`} className={secondaryBtn}>
                {liveLabel} <ArrowUpRight aria-hidden className="size-3.5" />
              </a>
            )}
            {p.preview && (
              <a href={p.preview} target="_blank" rel="noopener noreferrer" aria-label={`Live preview of ${p.title} (opens in a new tab)`} className={secondaryBtn}>
                Preview <ArrowUpRight aria-hidden className="size-3.5" />
              </a>
            )}
            {p.client && (
              <a href={p.client} target="_blank" rel="noopener noreferrer" aria-label={`${p.title} client code on GitHub (opens in a new tab)`} className={secondaryBtn}>
                <SiGithub aria-hidden className="size-4" /> Client
              </a>
            )}
            {p.server && (
              <a href={p.server} target="_blank" rel="noopener noreferrer" aria-label={`${p.title} server code on GitHub (opens in a new tab)`} className={secondaryBtn}>
                <SiGithub aria-hidden className="size-4" /> Server
              </a>
            )}
            {/* /work has the contact sidebar (ContactDrawer) mounted; the home page has its own contact section. */}
            {showcase && (
              <button
                type="button"
                onClick={() => openContactDrawer(`${p.title} (${p.role})`)}
                aria-label={`Ask Sakebul about ${p.title}`}
                className={secondaryBtn}
              >
                <MessageSquareText aria-hidden className="size-4" /> Ask about this
              </button>
            )}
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
        <div role="group" aria-label="Filter projects" className="flex max-w-full gap-0.5 overflow-x-auto rounded-full border border-line bg-ink-2/80 p-1 backdrop-blur-md [scrollbar-width:none] sm:gap-1 [&::-webkit-scrollbar]:hidden">
          {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0).map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => pick(f.key)}
                aria-pressed={active}
                className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm transition-colors sm:gap-2 sm:px-4 ${active ? "text-ink" : "text-dim hover:text-paper"}`}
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
      <div key={filter} className="space-y-20 sm:space-y-24">
        {items.map((p, i) => (
          <ProjectCard key={p.slug} p={p} i={i} total={total} Heading="h2" showcase />
        ))}
      </div>

      <div ref={sentinel} aria-hidden className="h-px" />
      {loading && (
        <div className="mt-20 grid gap-8 border-t border-line pt-10 lg:grid-cols-12 lg:gap-12" aria-hidden>
          <div className="aspect-[16/10] animate-pulse rounded-md border border-line bg-ink-2 lg:col-span-7" />
          <div className="space-y-4 lg:col-span-5">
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
      <div className="space-y-20 sm:space-y-24">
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
