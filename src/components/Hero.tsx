"use client";
import Image from "next/image";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowDownRight, ArrowUpRight, Sparkles } from "lucide-react";
import me from "../../public/me.png";
import { openChat } from "./ChatWidget";
import { useProfile } from "./SiteProvider";

const ease = [0.22, 1, 0.36, 1] as const;

const floatChips = [
  { t: "React", c: "top-[12%] -left-3 sm:-left-6", d: 0 },
  { t: "Next.js", c: "top-[46%] -right-3 sm:-right-5", d: 0.6 },
  { t: "Node · Mongo", c: "bottom-[24%] -left-3 sm:-left-8", d: 1.2 },
];

export default function Hero() {
  const profile = useProfile();
  const { scrollY } = useScroll();
  const imgY = useTransform(scrollY, [0, 800], [0, 120]);
  const textY = useTransform(scrollY, [0, 800], [0, -60]);

  return (
    <section id="top" className="hero-glow relative overflow-hidden pt-28 pb-20 sm:pt-36">
      <div className="mx-auto grid max-w-[1400px] gap-14 px-5 sm:px-8 lg:grid-cols-12 lg:gap-8">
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

          <h1 className="text-[clamp(2.6rem,6.1vw,6.3rem)] leading-[0.92] font-medium tracking-[-0.045em]">
            {[
              <>Hi, I&apos;m Sakebul —</>,
              <>
                I build <span className="serif text-volt">fast,</span>
              </>,
              <>
                <span className="serif">thoughtful</span> web products.
              </>,
            ].map((line, i) => (
              <span key={i} className="block overflow-hidden pb-[0.06em]">
                <motion.span
                  className="block"
                  initial={{ y: "110%" }}
                  animate={{ y: 0 }}
                  transition={{ duration: 1.1, delay: 0.25 + i * 0.1, ease }}
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h1>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8, duration: 0.8 }}
            className="mt-8 max-w-lg text-lg leading-relaxed text-dim text-pretty"
          >
            React & Next.js developer in {profile.location}, growing into full-stack, AI-driven
            engineering. I care about the details users feel — speed, clarity and polish.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1, duration: 0.8, ease }}
            className="mt-10"
          >
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#work"
                className="group inline-flex h-12 items-center gap-2 rounded-full bg-paper px-6 font-medium text-ink transition hover:bg-volt"
              >
                View my work
                <ArrowDownRight className="size-4 transition-transform group-hover:rotate-[-45deg]" />
              </a>
              {profile.features.chat && (
              <button
                onClick={() => openChat()}
                className="inline-flex h-12 items-center gap-2 rounded-full border border-volt/40 bg-volt/10 px-6 font-medium text-volt transition hover:bg-volt hover:text-ink"
              >
                <Sparkles className="size-4" /> Ask my AI
              </button>
              )}
              <a
                href={profile.resume}
                className="inline-flex h-12 items-center gap-2 rounded-full border border-line px-6 text-dim transition hover:border-paper/40 hover:text-paper"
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

        <div className="relative lg:col-span-5">
          <motion.div
            initial={{ opacity: 0, scale: 0.94, rotate: -2 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ delay: 0.4, duration: 1.2, ease }}
            className="relative mx-auto aspect-[4/5] w-full max-w-md"
          >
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
                key={c.t}
                className={`absolute ${c.c} rounded-full border border-line bg-ink/85 px-3.5 py-2 font-mono text-xs backdrop-blur-md`}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1, y: [0, -8, 0] }}
                transition={{
                  opacity: { delay: 1.2 + c.d / 3 },
                  scale: { delay: 1.2 + c.d / 3 },
                  y: { duration: 4, repeat: Infinity, ease: "easeInOut", delay: c.d },
                }}
              >
                {c.t}
              </motion.span>
            ))}

            <div className="absolute right-4 bottom-4 left-4 flex items-center justify-between rounded-2xl border border-white/10 bg-ink/80 px-4 py-3 backdrop-blur-md">
              <div>
                <p className="text-sm font-medium">{profile.name}</p>
                <p className="label !text-[0.62rem]">Jr. Frontend Dev @ Unlocklive</p>
              </div>
              <a
                href="#work"
                aria-label="See my work"
                className="grid size-10 place-items-center rounded-full bg-volt text-ink transition hover:rotate-45"
              >
                <ArrowDownRight className="size-4" />
              </a>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
