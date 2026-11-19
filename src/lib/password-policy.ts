/**
 * Admin password rules — shared by the browser (live checklist + meter) and the server (enforcement).
 */
export const MIN_LENGTH = 12;
export const MAX_BYTES = 72; // bcrypt limit

const COMMON = ["password", "admin", "sakebul", "islam", "qwerty", "letmein", "welcome", "123456", "portfolio", "dhaka"];

export type Rule = { id: string; label: string; ok: boolean };

export function passwordRules(pw: string): Rule[] {
  const lower = pw.toLowerCase();
  return [
    { id: "len", label: `At least ${MIN_LENGTH} characters`, ok: pw.length >= MIN_LENGTH },
    { id: "lower", label: "A lowercase letter", ok: /[a-z]/.test(pw) },
    { id: "upper", label: "An uppercase letter", ok: /[A-Z]/.test(pw) },
    { id: "digit", label: "A number", ok: /\d/.test(pw) },
    { id: "symbol", label: "A symbol (e.g. ! @ # $ %)", ok: /[^A-Za-z0-9]/.test(pw) },
    { id: "common", label: "No common words (password, admin, your name…)", ok: !!pw && !COMMON.some((w) => lower.includes(w)) },
    { id: "repeat", label: "No long repeats (aaaa, 1111)", ok: !!pw && !/(.)\1{3,}/.test(pw) },
  ];
}

/** 0–4 strength score for the meter. */
export function passwordScore(pw: string) {
  if (!pw) return 0;
  const rules = passwordRules(pw);
  const passed = rules.filter((r) => r.ok).length;
  let score = passed >= 7 ? 3 : passed >= 5 ? 2 : passed >= 3 ? 1 : 0;
  if (score === 3 && pw.length >= 16) score = 4;
  return score;
}

export const SCORE_LABEL = ["Too weak", "Weak", "Fair", "Strong", "Very strong"] as const;

/** Server-side check. Returns an error message, or null when the password is acceptable. */
export function passwordProblem(pw: string): string | null {
  if (new TextEncoder().encode(pw).length > MAX_BYTES) return `Use at most ${MAX_BYTES} bytes (about ${MAX_BYTES} characters).`;
  const failed = passwordRules(pw).filter((r) => !r.ok);
  return failed.length ? `New password needs: ${failed.map((r) => r.label.toLowerCase()).join("; ")}.` : null;
}
