/** Shared by the Leads board (client), its Server Actions and the page — no server-only imports here. */

export const STAGES = [
  { id: "new", label: "New", dot: "bg-paper/70", ring: "border-paper/30" },
  { id: "talking", label: "Talking", dot: "bg-iris", ring: "border-iris/50" },
  { id: "proposal", label: "Proposal", dot: "bg-amber-300", ring: "border-amber-300/50" },
  { id: "won", label: "Won", dot: "bg-volt", ring: "border-volt/50" },
  { id: "lost", label: "Lost", dot: "bg-red-400", ring: "border-red-400/50" },
] as const;

export type Stage = (typeof STAGES)[number]["id"];

export const isStage = (v: unknown): v is Stage => STAGES.some((s) => s.id === v);
export const stageLabel = (v: string) => STAGES.find((s) => s.id === v)?.label ?? "New";
/** Still in play (follow-ups only matter for these). */
export const isOpenStage = (v: string) => v !== "won" && v !== "lost";

export type Lead = {
  id: string;
  name: string;
  email: string;
  type: string;
  message: string;
  read: boolean;
  stage: Stage;
  notes: string;
  followUpAt: string | null; // ISO
  createdAt: string; // ISO
};

/* ───────── Dhaka time ─────────
 * Asia/Dhaka is UTC+6 all year (Bangladesh has no daylight saving), so a fixed offset is exact
 * and lets <input type="datetime-local"> work in Dhaka time whatever the browser's own zone is. */

export const TZ = "Asia/Dhaka";
const OFFSET = 6 * 3_600_000;

/** ISO → "YYYY-MM-DDTHH:mm" (Dhaka wall clock) for a datetime-local input. */
export const toDhakaInput = (iso: string) => new Date(new Date(iso).getTime() + OFFSET).toISOString().slice(0, 16);

/** datetime-local value (Dhaka wall clock) → ISO, or null if it isn't a valid date. */
export function fromDhakaInput(value: string): string | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - OFFSET;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Dhaka calendar day ("YYYY-MM-DD") of a timestamp. */
export const dhakaDay = (ms: number) => new Date(ms + OFFSET).toISOString().slice(0, 10);

/** `days` calendar days from today (Dhaka), at hh:mm Dhaka time → ISO. */
export function dhakaAt(nowMs: number, days: number, hh = 10, mm = 0) {
  const d = new Date(nowMs + OFFSET); // UTC fields of the shifted date = Dhaka wall clock
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days, hh, mm) - OFFSET).toISOString();
}

export const fmtDhaka = (iso: string, withYear = false) =>
  new Date(iso).toLocaleString("en-US", {
    timeZone: TZ,
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

export const fmtDhakaTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export type FollowUpState = "overdue" | "today" | "future";

/** Follow-up badge colours: red overdue · amber later today · dim another day. */
export const BADGE: Record<FollowUpState, string> = {
  overdue: "border-red-400/40 bg-red-400/10 text-red-300",
  today: "border-amber-300/40 bg-amber-300/10 text-amber-200",
  future: "border-line text-dim",
};

/** overdue = time has passed · today = later today (Dhaka) · future = another day. */
export function followUpState(iso: string | null, nowMs: number): FollowUpState | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (t <= nowMs) return "overdue";
  return dhakaDay(t) === dhakaDay(nowMs) ? "today" : "future";
}

/** Badge state for a lead: closed leads (won/lost) never show as overdue. */
export const leadFollowUpState = (lead: Lead, nowMs: number): FollowUpState | null =>
  lead.followUpAt ? (isOpenStage(lead.stage) ? followUpState(lead.followUpAt, nowMs) : "future") : null;

export function followUpText(lead: Lead, nowMs: number) {
  const state = leadFollowUpState(lead, nowMs);
  if (!state || !lead.followUpAt) return "";
  if (state === "overdue") return `Overdue · ${fmtDhaka(lead.followUpAt)}`;
  if (state === "today") return `Today ${fmtDhakaTime(lead.followUpAt)}`;
  return fmtDhaka(lead.followUpAt);
}

export const ago = (iso: string, nowMs: number) => {
  const s = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ });
};
