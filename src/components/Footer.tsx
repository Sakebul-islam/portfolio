import Link from "next/link";
import { ArrowUp } from "lucide-react";
import { footerNav } from "@/lib/data";
import { getProfile } from "@/lib/settings";
import LocalTime from "./LocalTime";
import Logo from "./Logo";

export default async function Footer() {
  const profile = await getProfile();
  return (
    <footer className="relative overflow-hidden border-t border-line pt-16">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-5 sm:grid-cols-3 sm:px-8">
        <div>
          <p className="label mb-3">Menu</p>
          <ul className="space-y-1.5">
            {footerNav.map((n) => (
              <li key={n.href}>
                <a href={n.href} className="text-dim transition hover:text-paper">{n.label}</a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="label mb-3">Socials</p>
          <ul className="space-y-1.5">
            {profile.socials.map((s) => (
              <li key={s.label}>
                <a href={s.href} target="_blank" rel="noopener noreferrer" className="text-dim transition hover:text-paper">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col items-start gap-4 sm:items-end">
          <p className="label">
            Local time · <LocalTime />
          </p>
          <Link href="/#top" className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm transition hover:border-paper/40">
            Back to top <ArrowUp className="size-4" />
          </Link>
        </div>
      </div>

      <p aria-hidden className="wordmark mt-16 text-center font-medium select-none">
        SAKEBUL
      </p>
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-5 py-6 text-xs text-dim sm:px-8">
        <span className="flex items-center gap-4">
          <Logo className="text-paper" />
          <span>© 2026</span>
        </span>
        <span>Designed & built with Next.js</span>
      </div>
    </footer>
  );
}
