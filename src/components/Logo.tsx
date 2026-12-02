/**
 * Sakebul Islam — logo.
 * Mark: a geometric "S" drawn as one continuous stroke, followed by an "I" that doubles as a
 * text cursor — a developer's signature. Wordmark: "Sakebul" in Geist + "Islam" in Instrument
 * Serif italic, matching the site's type pairing.
 */

export function LogoMark({ className = "size-9", title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={`logo-mark ${className}`}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <rect width="40" height="40" rx="11" fill="var(--volt)" />
      {/* subtle inner highlight */}
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="10.25" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" />
      <path
        className="logo-s"
        d="M21.7 12.4 A5 5 0 1 0 16.5 19 A5 5 0 1 1 11.3 25.6"
        fill="none"
        stroke="var(--on-volt)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
      />
      <line className="logo-caret" x1="27.5" y1="9.5" x2="27.5" y2="28.5" stroke="var(--on-volt)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export default function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`logo group inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="text-[1.05rem] leading-none font-medium tracking-[-0.03em] whitespace-nowrap">
        Sakebul <span className="serif text-[1.2rem] text-volt">Islam</span>
      </span>
    </span>
  );
}
