/** Client-safe date helpers for the content calendar. Dates are "YYYY-MM-DD" calendar days; times are "HH:MM" (24 h). */

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** "10:00" → "10:00 AM" */
export function time12(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "2026-11-20" → "Fri, 20 Nov" */
export function dayLabel(date: string, withYear = false) {
  return utc(date).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

/** "2026-11" → "November 2026" */
export function monthLabel(month: string) {
  return utc(`${month}-01`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
}

export const dayOfMonth = (date: string) => Number(date.slice(8, 10));

export const addDays = (date: string, n: number) => new Date(utc(date).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Current date + time in a time zone (call from event handlers, not during render). */
export function zonedClock(timeZone: string, at = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/**
 * Sensible default time for a new schedule: the auto-blog publish time, or — when that has already
 * passed on the chosen day — the next full hour (null if the day is basically over).
 */
export function defaultTime(date: string, preferred: string, timeZone: string) {
  const now = zonedClock(timeZone);
  if (date !== now.date || preferred > now.time) return preferred;
  const nextHour = Number(now.time.slice(0, 2)) + 1;
  return nextHour <= 23 ? `${String(nextHour).padStart(2, "0")}:00` : null;
}
