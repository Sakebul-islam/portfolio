"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowDownRight, ArrowUpRight, Sparkles } from "lucide-react";
import me from "../../public/me.png";
import { openChat } from "./ChatWidget";
import { StackIcon, stackIcons } from "./StackIcon";
import { useProfile } from "./SiteProvider";

const ease = [0.22, 1, 0.36, 1] as const;

// Floating tech chips around the portrait, each with its brand logo in the brand colour.
// A fixed pattern, not scattered: frontend on the left, backend on the right. Each side is evenly spaced
// (18% steps) and the right side sits half a step lower, so the chips zig-zag down the portrait and all
// stay above the name card at the bottom.
const LEFT = ["React", "Next.js", "TypeScript", "Tailwind"];
const RIGHT = ["Node.js", "Express", "PostgreSQL", "MongoDB"];
const CHIP_LABEL: Record<string, string> = { Tailwind: "Tailwind CSS" };
const TOPS_LEFT = ["top-[3%]", "top-[21%]", "top-[39%]", "top-[57%]"];
const TOPS_RIGHT = ["top-[12%]", "top-[30%]", "top-[48%]", "top-[66%]"];
const floatChips = [
  ...LEFT.map((name, i) => ({ name, c: `${TOPS_LEFT[i]} -left-3 sm:-left-6`, d: i * 0.5 })),
  ...RIGHT.map((name, i) => ({ name, c: `${TOPS_RIGHT[i]} -right-3 sm:-right-6`, d: i * 0.5 + 0.25 })),
];

// Heading lines as styled segments, so each letter can react to the pointer (see the effect below).
const HEADING: { t: string; cls?: string }[][] = [
  [{ t: "Hi, I'm Sakebul —" }],
  [{ t: "I build " }, { t: "fast,", cls: "serif text-volt" }],
  [{ t: "thoughtful", cls: "serif" }, { t: " web products." }],
];
const HEADING_TEXT = HEADING.map((l) => l.map((s) => s.t).join("")).join(" ");

/** One line of the heading: words never break; every letter is its own span. */
function HeadingLine({ segments }: { segments: { t: string; cls?: string }[] }) {
  return (
    <>
      {segments.map((seg, si) =>
        seg.t.split(/(\s+)/).map((word, wi) =>
          /^\s+$/.test(word) || !word ? (
            word
          ) : (
            <span key={`${si}-${wi}`} className={`inline-block whitespace-nowrap ${seg.cls ?? ""}`}>
              {[...word].map((ch, ci) => (
                <span key={ci} className="hero-lt">
                  {ch}
                </span>
              ))}
            </span>
          ),
        ),
      )}
    </>
  );
}

export default function Hero() {
  const profile = useProfile();
  const { scrollY } = useScroll();
  const textY = useTransform(scrollY, [0, 800], [0, -60]);
  // Portrait parallax follows the portrait's OWN position on screen (not the page's scroll), so it looks
  // the same on desktop (portrait beside the text) and on phones (portrait far below it). A small range
  // that stays inside the image's 24 px bleed: the face never slides behind the name card or leaves a gap.
  const portraitRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: portraitProgress } = useScroll({ target: portraitRef, offset: ["start end", "end start"] });
  const reduceMotion = useReducedMotion();
  // Desktop (≥ 1024 px, portrait beside the text) keeps the original page-scroll parallax; smaller screens
  // (portrait below the text) use the portrait-relative one.
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const desktopY = useTransform(scrollY, [0, 800], [0, 120]);
  const mobileY = useTransform(portraitProgress, [0, 1], [-20, 20]);
  const imgY = reduceMotion ? 0 : desktop ? desktopY : mobileY;

  // Mouse effects (mouse only, never with reduced motion): the colour field follows the pointer, and the
  // heading's letters drift away from it with a little 3D tilt. Lines unclip once the intro has played.
  const sectionRef = useRef<HTMLElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setIntroDone(true), 1600);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    const section = sectionRef.current;
    const field = fieldRef.current;
    const h1 = headingRef.current;
    if (!section || !field || !h1 || !introDone) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const letters = [...h1.querySelectorAll<HTMLElement>(".hero-lt")];
    // Letter centres relative to the heading, measured at rest (no transforms applied).
    let centres: { x: number; y: number }[] = [];
    const measure = () => {
      letters.forEach((l) => (l.style.transform = ""));
      const h = h1.getBoundingClientRect();
      centres = letters.map((l) => {
        const b = l.getBoundingClientRect();
        return { x: b.left - h.left + b.width / 2, y: b.top - h.top + b.height / 2 };
      });
    };
    measure();

    const R = 240;
    let px = 0, py = 0, fx = 70, fy = 14, tx = 70, ty = 14;
    let raf = 0, pending = false, lettersOn = false;
    field.classList.add("is-live");

    const frame = () => {
      pending = false;
      // Field: ease toward the pointer (percent of the hero).
      fx += (tx - fx) * 0.12;
      fy += (ty - fy) * 0.12;
      field.style.setProperty("--mx", `${fx.toFixed(2)}%`);
      field.style.setProperty("--my", `${fy.toFixed(2)}%`);

      // Letters: only while the pointer is near the heading.
      const h = h1.getBoundingClientRect();
      const near = px > h.left - R && px < h.right + R && py > h.top - R && py < h.bottom + R;
      if (near) {
        lettersOn = true;
        for (let i = 0; i < letters.length; i++) {
          const c = centres[i];
          const dx = px - (h.left + c.x);
          const dy = py - (h.top + c.y);
          const d = Math.hypot(dx, dy);
          if (d > R) {
            if (letters[i].style.transform) letters[i].style.transform = "";
            continue;
          }
          const f = 1 - d / R;
          letters[i].style.transform =
            `perspective(900px) translate3d(${(-dx * 0.055 * f).toFixed(1)}px, ${(-dy * 0.09 * f).toFixed(1)}px, ${(f * 48).toFixed(1)}px) ` +
            `rotateY(${(dx * 0.04 * f).toFixed(2)}deg) rotateX(${(-dy * 0.055 * f).toFixed(2)}deg)`;
        }
      } else if (lettersOn) {
        lettersOn = false;
        letters.forEach((l) => (l.style.transform = ""));
      }
      if (Math.abs(tx - fx) + Math.abs(ty - fy) > 0.05) raf = requestAnimationFrame(frame);
      else raf = 0;
    };
    const kick = () => {
      if (!pending && !raf) {
        pending = true;
        raf = requestAnimationFrame(frame);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      px = e.clientX;
      py = e.clientY;
      const r = section.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      tx = Math.max(0, Math.min(100, ((px - r.left) / r.width) * 100));
      ty = Math.max(0, Math.min(100, ((py - r.top) / r.height) * 100));
      kick();
    };
    const onResize = () => setTimeout(measure, 200);

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
      letters.forEach((l) => (l.style.transform = ""));
      field.classList.remove("is-live");
    };
  }, [introDone]);

  return (
    <section ref={sectionRef} className="hero-glow relative overflow-hidden pt-28 pb-20 sm:pt-36">
      <div ref={fieldRef} aria-hidden className="hero-field" />
      <div className="relative mx-auto grid max-w-[1400px] gap-14 px-5 sm:px-8 lg:grid-cols-12 lg:gap-8">
        <motion.div style={{ y: textY }} className="lg:col-span-7">
          {profile.available && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.6 }}
            className="mb-8 inline-flex items-center gap-2.5 rounded-full border border-line bg-ink-2/60 py-1.5 pr-4 pl-2 text-xs"
          >
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-volt opacity-70" />
              <span className="relative inline-flex size-2.5 rounded-full bg-volt" />
            </span>
            <span className="text-dim">{profile.availableText}</span>
          </motion.div>
          )}

          <h1 ref={headingRef} className="text-[clamp(2.6rem,6.1vw,6.3rem)] leading-[0.92] font-medium tracking-[-0.045em]">
            <span className="sr-only">{HEADING_TEXT}</span>
            {HEADING.map((segments, i) => (
              <span key={i} aria-hidden className={`block pb-[0.06em] ${introDone ? "" : "overflow-hidden"}`}>
                <motion.span
                  className="block"
                  initial={{ y: "110%" }}
                  animate={{ y: 0 }}
                  transition={{ duration: 1.1, delay: 0.25 + i * 0.1, ease }}
                >
                  <HeadingLine segments={segments} />
                </motion.span>
              </span>
            ))}
          </h1>

          {/* Visible from the very first paint (no fade) — this paragraph is the page's LCP element. */}
          <p className="mt-8 max-w-lg text-lg leading-relaxed text-dim text-pretty">
            Full-stack developer in {profile.location}: React and Next.js on the front, Node.js,
            Express and PostgreSQL on the back. I care about the details users feel — speed, clarity and polish.
          </p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1, duration: 0.8, ease }}
            className="mt-10"
          >
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#work"
                className="btn btn-light btn-magnetic h-12 rounded-full px-6"
              >
                View my work
                <ArrowDownRight className="size-4" />
              </a>
              {profile.features.chat && (
              <button
                onClick={() => openChat()}
                className="btn btn-soft btn-magnetic h-12 rounded-full px-6"
              >
                <Sparkles className="size-4" /> Ask my AI
              </button>
              )}
              <a
                href={profile.resume}
                className="btn btn-ghost h-12 rounded-full px-6 text-dim hover:text-paper"
              >
                Resume <ArrowUpRight className="size-4" />
              </a>
            </div>
            {profile.features.chat && (
            <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-dim">
              <span>Try asking:</span>
              {["What have you built?", "Where do you work?"].map((c) => (
                <button
                  key={c}
                  onClick={() => openChat(c)}
                  className="rounded-full border border-line px-3 py-1.5 transition hover:border-volt/50 hover:text-paper"
                >
                  {c}
                </button>
              ))}
            </div>
            )}
          </motion.div>
        </motion.div>

        <div ref={portraitRef} className="relative lg:col-span-5">
          <motion.div
            initial={{ opacity: 0, scale: 0.94, rotate: -2 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ delay: 0.4, duration: 1.2, ease }}
            className="relative mx-auto aspect-[4/5] w-full max-w-md"
          >
            <div data-tilt="7" className="relative h-full w-full">
            <div className="absolute inset-0 overflow-hidden rounded-[2rem] bg-gradient-to-br from-volt via-[#b7e34a] to-iris">
              <div className="dot-grid absolute inset-0 opacity-40 mix-blend-multiply" />
              <motion.div style={{ y: imgY }} className="absolute inset-x-0 top-6 -bottom-6">
                <Image
                  src={me}
                  alt="Portrait of Sakebul Islam"
                  fill
                  preload
                  placeholder="blur"
                  sizes="(min-width: 1024px) 420px, 90vw"
                  className="object-cover object-top"
                />
              </motion.div>
            </div>

            {floatChips.map((c) => (
              <motion.span
                key={c.name}
                className={`absolute ${c.c} inline-flex items-center gap-1.5 rounded-full border border-line bg-ink/85 py-1.5 pr-2.5 pl-2 font-mono text-[10px] backdrop-blur-md sm:gap-2 sm:py-2 sm:pr-3.5 sm:pl-2.5 sm:text-xs`}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1, y: [0, -8, 0] }}
                transition={{
                  opacity: { delay: 1.2 + c.d / 3 },
                  scale: { delay: 1.2 + c.d / 3 },
                  y: { duration: 4, repeat: Infinity, ease: "easeInOut", delay: c.d },
                }}
              >
                <StackIcon name={c.name} className="size-3 sm:size-3.5" style={{ color: stackIcons[c.name]?.color }} />
                {CHIP_LABEL[c.name] ?? c.name}
              </motion.span>
            ))}

            <div className="absolute right-4 bottom-4 left-4 flex items-center justify-between rounded-2xl border border-white/10 bg-ink/80 px-4 py-3 backdrop-blur-md">
              <div>
                <p className="text-sm font-medium">{profile.name}</p>
                <p className="label !text-[0.62rem]">Full-Stack Developer</p>
              </div>
              <a
                href="#work"
                aria-label="See my work"
                className="grid size-10 place-items-center rounded-full bg-volt text-ink transition hover:rotate-45"
              >
                <ArrowDownRight className="size-4" />
              </a>
            </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
