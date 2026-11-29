import Link from "next/link";
import { ArrowUpRight, MapPin } from "lucide-react";
import { stack } from "@/lib/data";
import { getProfile } from "@/lib/settings";
import { Reveal, SectionHead } from "./Reveal";
import { StackIcon, stackIcons } from "./StackIcon";
import TextReveal from "./TextReveal";
import LocalTime from "./LocalTime";

export default async function About() {
  const profile = await getProfile();
  return (
    <section id="about" className="mx-auto max-w-[1400px] px-5 py-28 sm:px-8">
      <SectionHead index="02" label="About" title={[<span key="1">A developer who</span>, <span key="2">sweats the <span className="serif">details.</span></span>]} />

      <div className="mb-24 md:ml-[25%] md:max-w-4xl">
        <TextReveal text="I started with React and fell in love with the craft of interfaces — the timing of an animation, the rhythm of a layout, the speed of a page. Today I build full-stack products with the MERN stack and I'm leveling up into TypeScript, PostgreSQL, Docker and AI systems." />
        <Link
          href="/about"
          className="group mt-8 inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm text-dim transition hover:border-paper/25 hover:text-paper"
        >
          Read my full story
          <ArrowUpRight className="size-4 transition-transform duration-500 group-hover:rotate-45 group-hover:text-volt" />
        </Link>
      </div>

      <div className="grid auto-rows-[minmax(180px,auto)] gap-4 md:grid-cols-4">
        {/* Bio */}
        <Reveal className="tile p-7 md:col-span-2 md:row-span-2">
          <p className="label">Who I am</p>
          <p className="mt-6 text-2xl leading-snug tracking-tight text-pretty">
            Hi, I&apos;m <span className="serif text-volt">Sakebul Islam</span> — a React developer on a
            journey to mastering full-stack engineering.
          </p>
          <p className="mt-5 leading-relaxed text-dim text-pretty">
            My core is React.js, Next.js, Node.js, Express.js and MongoDB. I&apos;m a detail-oriented
            craftsman who strives for pixel-perfection, from concept to deployment — and I keep
            learning so I stay at the front of what the web can do.
          </p>
          <p className="mt-8 font-mono text-sm text-volt">{"// let's build the future together."}</p>
        </Reveal>

        {/* Location */}
        <Reveal delay={0.05} className="tile dot-grid relative overflow-hidden p-7">
          <p className="label flex items-center gap-2">
            <MapPin className="size-3.5" /> Based in
          </p>
          <p className="mt-4 text-2xl font-medium tracking-tight">{profile.location}</p>
          <p className="mt-1 font-mono text-sm text-dim">
            <LocalTime seconds /> · GMT+6
          </p>
          <span className="absolute right-6 bottom-6 size-3 rounded-full bg-volt shadow-[0_0_0_8px_rgba(212,255,63,.15),0_0_0_18px_rgba(212,255,63,.07)]" />
        </Reveal>

        {/* Experience stat */}
        <Reveal delay={0.1} className="tile flex flex-col justify-between p-7">
          <p className="label">Experience</p>
          <div>
            <p className="text-6xl font-medium tracking-tighter">
              2.5<span className="text-volt">+</span>
            </p>
            <p className="mt-1 text-sm text-dim">years shipping production UI at Unlocklive</p>
          </div>
        </Reveal>

        {/* Projects stat */}
        <Reveal delay={0.05} className="tile flex flex-col justify-between p-7">
          <p className="label">Shipped</p>
          <div>
            <p className="text-6xl font-medium tracking-tighter">
              03<span className="text-volt">.</span>
            </p>
            <p className="mt-1 text-sm text-dim">full-stack apps, client to server</p>
          </div>
        </Reveal>

        {/* CTA */}
        <Reveal delay={0.1}>
          <a
            href="#contact"
            className="group flex h-full min-h-[180px] flex-col justify-between rounded-[1.5rem] bg-volt p-7 text-ink"
          >
            <p className="font-mono text-[0.72rem] tracking-[0.14em] uppercase">Open to work</p>
            <div className="flex items-end justify-between">
              <p className="text-3xl leading-none font-medium tracking-tight">
                Let&apos;s
                <br />
                talk
              </p>
              <ArrowUpRight className="size-8 transition-transform duration-500 group-hover:rotate-45" />
            </div>
          </a>
        </Reveal>

        {/* Stack */}
        <Reveal className="tile p-7 md:col-span-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="label">Toolbox</p>
            <p className="text-xs text-dim">Hover to colorize</p>
          </div>
          <ul className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-9">
            {stack.map((s) => (
              <li
                key={s}
                className="group/i flex flex-col items-center gap-2 rounded-2xl border border-line px-2 py-4 text-center transition hover:border-paper/25 hover:bg-ink-3"
              >
                <span
                  className="text-dim transition-colors group-hover/i:text-[var(--c)]"
                  style={{ ["--c" as string]: stackIcons[s]?.color }}
                >
                  <StackIcon name={s} className="size-7" />
                </span>
                <span className="text-[0.7rem] text-dim">{s}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
