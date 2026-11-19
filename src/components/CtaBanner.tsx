import Link from "next/link";
import { ArrowUpRight, FileText, Mail } from "lucide-react";
import { getProfile } from "@/lib/settings";
import { LogoMark } from "./Logo";
import { Reveal } from "./Reveal";

/** Big, modern call-to-action card used at the end of inner pages. */
export default async function CtaBanner({
  eyebrow = "Let's work together",
  title = (
    <>
      Have a project in mind? <span className="serif text-volt">Let&apos;s build it.</span>
    </>
  ),
  text = "Open to full-time roles, freelance projects and collaborations. I usually reply within 24 hours.",
}: {
  eyebrow?: string;
  title?: React.ReactNode;
  text?: string;
}) {
  const profile = await getProfile();
  return (
    <section className="mx-auto max-w-[1400px] px-5 pb-28 sm:px-8">
      <Reveal>
        <div className="group relative isolate overflow-hidden rounded-2xl border border-line bg-ink-2 px-6 py-14 sm:px-12 sm:py-20">
          {/* animated aurora */}
          <div aria-hidden className="cta-blob absolute -top-32 -left-20 -z-10 size-[28rem] rounded-full bg-volt/25 blur-[90px]" />
          <div aria-hidden className="cta-blob cta-blob-2 absolute -right-24 -bottom-40 -z-10 size-[30rem] rounded-full bg-iris/25 blur-[100px]" />
          {/* grid texture */}
          <div
            aria-hidden
            className="absolute inset-0 -z-10 opacity-[0.08]"
            style={{
              backgroundImage: "linear-gradient(var(--paper) 1px, transparent 1px), linear-gradient(90deg, var(--paper) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
              maskImage: "radial-gradient(ellipse at center, #000 35%, transparent 75%)",
              WebkitMaskImage: "radial-gradient(ellipse at center, #000 35%, transparent 75%)",
            }}
          />
          {/* oversized logo watermark */}
          <LogoMark className="pointer-events-none absolute -right-10 -bottom-10 -z-10 size-72 rotate-12 opacity-[0.05] transition-transform duration-700 group-hover:rotate-6" />

          <div className="relative mx-auto flex max-w-3xl flex-col items-center text-center">
            <span className="inline-flex items-center gap-2 rounded-md border border-line bg-ink/60 px-3 py-1.5 text-xs text-dim backdrop-blur">
              {profile.available ? (
                <>
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-volt opacity-70" />
                    <span className="relative inline-flex size-2 rounded-full bg-volt" />
                  </span>
                  {profile.availableText}
                </>
              ) : (
                eyebrow
              )}
            </span>

            <h2 className="mt-6 text-[clamp(2.2rem,5.5vw,4.5rem)] leading-[0.98] font-medium tracking-[-0.035em] text-balance">{title}</h2>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-dim text-pretty">{text}</p>

            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link
                href="/contact"
                className="btn btn-primary btn-magnetic h-12 rounded-lg px-6"
              >
                Start a conversation
                <ArrowUpRight className="size-4" />
              </Link>
              <a
                href={`mailto:${profile.email}`}
                className="btn btn-ghost h-12 rounded-lg px-5"
              >
                <Mail className="size-4 text-dim" /> Email me
              </a>
              <a
                href={profile.resume}
                className="btn btn-ghost h-12 rounded-lg px-5 text-dim hover:text-paper"
              >
                <FileText className="size-4" /> Resume
              </a>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
