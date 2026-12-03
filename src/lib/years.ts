/**
 * Whole months from a YYYY-MM start to `now`, counting the start month (Apr 2024 → Dec 2026 = 33),
 * as years rounded to one decimal (33 months = 2.75 → "2.8").
 */
export function yearsSince(start: string, now: Date) {
  const [y, m] = start.split("-").map(Number);
  const months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m) + 1;
  return (Math.round((months / 12) * 10) / 10).toFixed(1);
}
