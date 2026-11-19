import type { Metadata } from "next";
import { EyeOff, PenLine, ShieldCheck } from "lucide-react";
import Breadcrumbs from "@/components/Breadcrumbs";
import { Reveal } from "@/components/Reveal";
import TestimonialForm from "./TestimonialForm";

export const metadata: Metadata = {
  title: "Leave a testimonial",
  description: "Worked with Sakebul Islam? Share a few words about the experience.",
  alternates: { canonical: "/testimonial" },
  robots: { index: false, follow: false },
};

const notes = [
  { icon: ShieldCheck, title: "Shown only after I approve it", text: "With your name, role and company. I may fix an obvious typo, but never your meaning." },
  { icon: EyeOff, title: "Your email stays private", text: "It's optional, never shown, and only used if I need to check something with you." },
  { icon: PenLine, title: "Two minutes is plenty", text: "What we worked on, how it went, and what stood out. Specifics help future clients most." },
];

export default function TestimonialPage() {
  return (
    <main className="page-glow mx-auto max-w-[1400px] px-5 pt-36 pb-28 sm:px-8">
      <Breadcrumbs items={[{ label: "Testimonial" }]} />
      <p className="label mt-8">Testimonial · Takes about 2 minutes</p>
      <h1 className="mt-6 max-w-4xl text-[clamp(2.6rem,6.5vw,6rem)] leading-[0.94] font-medium tracking-[-0.045em]">
        Worked with me? <span className="serif text-volt">Say a few words.</span>
      </h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-dim text-pretty">
        Thank you for taking the time. An honest note about working together helps future clients decide — and means a lot to me.
      </p>

      <div className="mt-14 grid gap-6 lg:grid-cols-12">
        <Reveal className="lg:col-span-7">
          <TestimonialForm />
        </Reveal>
        <Reveal delay={0.1} className="lg:col-span-5">
          <ul className="space-y-3">
            {notes.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4 rounded-2xl border border-line bg-ink-2 p-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-volt/10 text-volt">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-dim">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </main>
  );
}
