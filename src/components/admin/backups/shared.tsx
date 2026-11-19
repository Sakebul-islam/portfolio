"use client";

export const card = "rounded-2xl border border-line bg-ink-2 p-5 sm:p-6";
export const h2 = "flex items-center gap-2 text-base font-medium";

export const kb = (bytes?: number) =>
  bytes == null ? "—" : bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Date in the viewer's own time zone (the server renders UTC; the browser corrects it without a hydration warning). */
export function LocalTime({ iso, dateOnly }: { iso: string; dateOnly?: boolean }) {
  const d = new Date(iso);
  const text = d.toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit", hour12: true }),
  });
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
