import { extraTracks, missions } from "@/lib/data";
import { Reveal, SectionHead } from "./Reveal";

export default function Learning() {
  return (
    <section id="learning" className="mx-auto max-w-[1400px] px-5 py-28 sm:px-8">
      <SectionHead
        index="04"
        label="Learning"
        title={[
          <span key="1">Where I&apos;m</span>,
          <span key="2">
            <span className="serif">headed</span> next.
          </span>,
        ]}
      />

      <div className="grid gap-12 lg:grid-cols-12">
        <Reveal className="lg:col-span-4">
          <p className="label">In progress · 2026</p>
          <h3 className="mt-3 text-2xl font-medium tracking-tight">
            Next Level <span className="serif text-volt">AI-Driven</span> Software Engineering Bootcamp
          </h3>
          <p className="mt-4 leading-relaxed text-dim text-pretty">
            Six missions that take me from TypeScript foundations to shipping production AI systems —
            backends, databases, a complete SaaS, Docker &amp; CI/CD, then LLM apps, RAG and agents.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <span className="label mr-1 w-full">Bonus tracks</span>
            {extraTracks.map((t) => (
              <span key={t} className="rounded-full border border-line px-3 py-1 text-sm text-dim">
                {t}
              </span>
            ))}
          </div>
        </Reveal>

        <ul className="border-t border-line lg:col-span-8">
          {missions.map((m, i) => (
            <Reveal key={m.n} delay={i * 0.04} y={16}>
              <li className="group relative flex items-center gap-6 overflow-hidden border-b border-line px-2 py-6">
                <span className="absolute inset-0 origin-left scale-x-0 bg-volt transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-x-100" />
                <span className="relative font-mono text-sm text-dim transition-colors group-hover:text-ink">
                  {m.n}
                </span>
                <span className="relative flex-1 text-2xl font-medium tracking-tight transition-colors group-hover:text-ink sm:text-3xl">
                  {m.title}
                </span>
                <span className="relative hidden max-w-[16rem] text-right text-sm text-dim transition-colors group-hover:text-ink md:block">
                  {m.detail}
                </span>
              </li>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
