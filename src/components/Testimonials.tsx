import Link from "next/link";
import { ArrowUpRight, Quote, Star } from "lucide-react";
import type { Testimonial } from "@/lib/testimonials";
import { Reveal, SectionHead } from "./Reveal";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function Stars({ rating }: { rating: number }) {
  return (
    <div role="img" aria-label={`Rated ${rating} out of 5`} className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={`size-4 ${n <= rating ? "fill-volt text-volt" : "text-line"}`} />
      ))}
    </div>
  );
}

/** Homepage section: approved client testimonials (featured first). Hidden until there's at least one. */
export default function Testimonials({ items }: { items: Testimonial[] }) {
  if (items.length === 0) return null;
  return (
    <section id="testimonials" className="mx-auto max-w-[1400px] px-5 py-8 md:py-10 sm:px-8">
      <SectionHead
        index="✦"
        label="Kind words"
        title={[
          <span key="1">What people say</span>,
          <span key="2">
            about <span className="serif">working together.</span>
          </span>,
        ]}
        aside={
          <Link href="/testimonial" className="btn btn-ghost h-10 rounded-full px-4 text-sm text-dim hover:text-paper">
            Worked with me? <ArrowUpRight className="size-4" />
          </Link>
        }
      />
      <div className="columns-1 gap-6 sm:columns-2 lg:columns-3">
        {items.map((t, i) => {
          const who = [t.role, t.company].filter(Boolean).join(" · ");
          return (
            <Reveal key={t.id} delay={(i % 3) * 0.06} className="mb-6 break-inside-avoid">
              <figure
                className={`relative rounded-2xl border bg-ink-2 p-6 transition duration-300 hover:-translate-y-0.5 sm:p-7 ${
                  t.featured ? "border-volt/30 hover:border-volt/50" : "border-line hover:border-paper/20"
                }`}
              >
                <Quote aria-hidden className="absolute top-6 right-6 size-8 text-volt/15" />
                <Stars rating={t.rating} />
                <blockquote className={`mt-5 leading-relaxed whitespace-pre-line text-pretty text-paper/90 ${t.featured ? "text-lg" : "text-[1.02rem]"}`}>
                  <p>“{t.text}”</p>
                </blockquote>
                <figcaption className="mt-6 flex items-center gap-3 border-t border-line pt-5">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-volt/10 text-sm font-medium text-volt">
                    {initials(t.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{t.name}</span>
                    {who && <span className="block truncate text-xs text-dim">{who}</span>}
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}
