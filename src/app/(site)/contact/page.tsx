import type { Metadata } from "next";
import { ArrowUpRight, CalendarClock, MailCheck, MessageSquareText, Rocket } from "lucide-react";
import Contact from "@/components/Contact";
import { Reveal } from "@/components/Reveal";
import { getProfile } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Contact",
  description: "Hire Sakebul Islam — React & Next.js developer in Dhaka. Open to full-time roles, freelance projects and collaborations.",
  alternates: { canonical: "/contact" },
};

const steps = [
  { icon: MessageSquareText, title: "You send a message", text: "Tell me about the project, role or idea — a few lines is plenty." },
  { icon: MailCheck, title: "I reply within a day", text: "Usually much sooner. Dhaka time is GMT+6, so mornings in Europe overlap nicely." },
  { icon: CalendarClock, title: "We have a quick call", text: "15–30 minutes to understand goals, scope and timeline." },
  { icon: Rocket, title: "We get building", text: "Clear milestones, regular updates and clean, maintainable code." },
];

const faqs = [
  { q: "Are you available for full-time roles?", a: "Yes. I'm currently a Jr. Frontend Developer at Unlocklive IT Limited and open to new opportunities — on-site in Dhaka or remote." },
  { q: "Do you take freelance projects?", a: "Yes — especially React / Next.js frontends, landing pages, dashboards and full-stack MERN apps." },
  { q: "What's your main stack?", a: "React, Next.js, TypeScript, Tailwind, Node, Express, MongoDB and PostgreSQL. I'm currently adding Docker and AI features (LangChain, RAG)." },
  { q: "Which time zone do you work in?", a: "Dhaka, Bangladesh (GMT+6). I'm flexible about overlapping hours for calls." },
];

export default async function ContactPage() {
  const profile = await getProfile();
  return (
    <main>
      <section className="hero-glow mx-auto max-w-[1400px] px-5 pt-36 sm:px-8">
        <p className="label">Contact · Usually replies within a day</p>
        <h1 className="mt-6 max-w-5xl text-[clamp(2.8rem,7.5vw,7rem)] leading-[0.92] font-medium tracking-[-0.045em]">
          Let&apos;s make something <span className="serif text-volt">people love.</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-dim text-pretty">
          Whether it&apos;s a full-time role, a freelance project or just a question — I&apos;d love to hear from you.
        </p>
      </section>

      <Contact />

      <section className="mx-auto max-w-[1400px] px-5 pb-10 sm:px-8">
        <p className="label mb-8">What happens next</p>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={i * 0.06}>
              <li className="tile h-full p-6">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-volt/10 text-volt">
                    <Icon className="size-5" />
                  </span>
                  <span className="font-mono text-xs text-dim">0{i + 1}</span>
                </div>
                <h3 className="mt-5 text-lg font-medium tracking-tight">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-dim">{text}</p>
              </li>
            </Reveal>
          ))}
        </ol>
      </section>

      <section className="mx-auto grid max-w-[1400px] gap-10 px-5 py-24 sm:px-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <p className="label">FAQ</p>
          <h2 className="mt-4 text-4xl font-medium tracking-tight">
            Quick <span className="serif text-volt">answers.</span>
          </h2>
          <p className="mt-4 text-dim">
            Still curious? Ask my AI in the corner, or email{" "}
            <a href={`mailto:${profile.email}`} className="text-paper underline decoration-volt/50 underline-offset-4 hover:text-volt">
              {profile.email}
            </a>
            .
          </p>
        </div>
        <div className="divide-y divide-line border-y border-line lg:col-span-8">
          {faqs.map((f) => (
            <details key={f.q} className="group py-5">
              <summary className="flex list-none items-center justify-between gap-6 text-lg font-medium [&::-webkit-details-marker]:hidden">
                {f.q}
                <ArrowUpRight className="size-5 shrink-0 text-dim transition group-open:rotate-90 group-open:text-volt" />
              </summary>
              <p className="mt-3 max-w-2xl leading-relaxed text-dim">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}
