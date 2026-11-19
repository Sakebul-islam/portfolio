/** "00:00" → "12:00 am", "13:30" → "1:30 pm" (shared by server and client components). */
export function fmt12(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = ((h ?? 0) % 12) || 12;
  return `${hour}:${String(m ?? 0).padStart(2, "0")} ${(h ?? 0) < 12 ? "am" : "pm"}`;
}
