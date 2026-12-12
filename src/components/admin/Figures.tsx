/** Figures side by side in one box, split by hairlines. Keep the count a multiple of the columns. */
export function Figures({ children, className = "sm:grid-cols-4" }: { children: React.ReactNode; className?: string }) {
  return <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line ${className}`}>{children}</div>;
}

export function Figure({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-ink-2 px-3.5 py-4 sm:px-5">
      <p className="text-sm text-dim">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {children && <p className="mt-1 text-xs text-dim">{children}</p>}
    </div>
  );
}
