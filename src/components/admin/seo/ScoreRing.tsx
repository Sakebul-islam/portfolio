/** Circular 0–100 score (red < 50, amber < 80, volt ≥ 80). */
export function scoreTone(score: number) {
  if (score >= 80) return { text: "text-volt", stroke: "stroke-volt", bg: "bg-volt/10 border-volt/30" };
  if (score >= 50) return { text: "text-amber-300", stroke: "stroke-amber-300", bg: "bg-amber-300/10 border-amber-300/30" };
  return { text: "text-red-300", stroke: "stroke-red-400", bg: "bg-red-400/10 border-red-400/30" };
}

export default function ScoreRing({ score, size = 44, label }: { score: number; size?: number; label?: string }) {
  const tone = scoreTone(score);
  const r = 16;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label ?? `SEO score ${score} out of 100`}>
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" strokeWidth="3.5" className="stroke-ink-3" />
        <circle cx="20" cy="20" r={r} fill="none" strokeWidth="3.5" strokeLinecap="round" className={tone.stroke} strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />
      </svg>
      <span className={`font-mono font-semibold ${tone.text}`} style={{ fontSize: size * 0.3 }} aria-hidden>
        {score}
      </span>
    </span>
  );
}
