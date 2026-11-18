import { stack } from "@/lib/data";
import { StackIcon } from "./StackIcon";

export default function TechMarquee() {
  const row = [...stack, ...stack];
  return (
    <section aria-label="Tech stack" className="marquee-wrap fade-x overflow-hidden border-y border-line py-6">
      <div className="marquee" style={{ ["--speed" as string]: "50s" }}>
        {row.map((s, i) => (
          <span key={i} className="mx-6 inline-flex items-center gap-3 text-xl font-medium whitespace-nowrap text-dim sm:text-2xl">
            <StackIcon name={s} className="size-6" />
            {s}
            <span className="ml-6 text-volt">✦</span>
          </span>
        ))}
      </div>
    </section>
  );
}
