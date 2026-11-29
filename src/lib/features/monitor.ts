import "server-only";
import { and, desc, eq, gte, like, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { clearSettingsMemo } from "@/lib/settings";
import { escapeHtml, mailConfig, notifyOwner } from "@/lib/mailer";

/**
 * Uptime & security monitor (feature 10).
 * The scheduler (Netlify every 5 min on the live site, the dev clock locally) pings "/" and "/blog"
 * and hands the results to recordUptime(). Emails you once when the site keeps failing, and once when it's back.
 */
export type Ping = { target: string; ok: boolean; status: number; ms: number };

export const MONITOR_TZ = "Asia/Dhaka";
const STATE_KEY = "monitor.state";
const SLOW_MS = 5_000;
const KEEP_CHECKS_DAYS = 30;
const KEEP_AUDIT_DAYS = 180;
const DAY = 86_400_000;

/* ───────── state machine ───────── */

export type MonitorState = {
  down: boolean;
  /** When the current up/down period started. */
  since: string | null;
  /** When the "failing" email went out for the current outage (null = not sent). */
  alertedAt: string | null;
  /** Consecutive checks where every page failed. */
  failCount: number;
  /** Average response > 5 s twice in a row (no email, shown on the Monitor page). */
  slow: boolean;
  slowCount: number;
  slowSince: string | null;
  lastCheck: string | null;
};

const INITIAL: MonitorState = { down: false, since: null, alertedAt: null, failCount: 0, slow: false, slowCount: 0, slowSince: null, lastCheck: null };

export type Alert = { kind: "failing"; since: string; failCount: number } | { kind: "recovered"; since: string; downMs: number } | null;

/** Pure transition: previous state + this check's pings → next state and which email (if any) to send. */
export function nextMonitorState(prev: MonitorState, pings: Ping[], now: Date): { state: MonitorState; alert: Alert } {
  const at = now.toISOString();
  const s: MonitorState = { ...INITIAL, ...prev, lastCheck: at };
  let alert: Alert = null;
  const allFailed = pings.length > 0 && pings.every((p) => !p.ok);

  if (allFailed) {
    s.failCount = prev.failCount + 1;
    if (!prev.down) Object.assign(s, { down: true, since: at, alertedAt: null });
    if (s.failCount >= 2 && !s.alertedAt) {
      s.alertedAt = at;
      alert = { kind: "failing", since: s.since ?? at, failCount: s.failCount };
    }
  } else {
    if (prev.down) {
      if (prev.alertedAt) alert = { kind: "recovered", since: prev.since ?? at, downMs: now.getTime() - Date.parse(prev.since ?? at) };
      Object.assign(s, { down: false, since: at, alertedAt: null });
    } else if (!s.since) s.since = at;
    s.failCount = 0;

    const okMs = pings.filter((p) => p.ok).map((p) => p.ms);
    const avg = okMs.reduce((a, b) => a + b, 0) / Math.max(1, okMs.length);
    if (avg > SLOW_MS) {
      s.slowCount = prev.slowCount + 1;
      if (s.slowCount >= 2 && !prev.slow) Object.assign(s, { slow: true, slowSince: at });
    } else Object.assign(s, { slow: false, slowCount: 0, slowSince: null });
  }
  return { state: s, alert };
}

export async function readMonitorState(): Promise<MonitorState> {
  if (!db) return INITIAL;
  try {
    // Straight from the table (not the 30 s settings memo): another instance may have just written it.
    const [row] = await db.select({ value: schema.settings.value }).from(schema.settings).where(eq(schema.settings.key, STATE_KEY)).limit(1);
    return row ? { ...INITIAL, ...(JSON.parse(row.value) as Partial<MonitorState>) } : INITIAL;
  } catch {
    return INITIAL;
  }
}

async function writeMonitorState(state: MonitorState) {
  if (!db) return;
  const value = JSON.stringify(state);
  await db
    .insert(schema.settings)
    .values({ key: STATE_KEY, value, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  clearSettingsMemo();
}

/* ───────── emails ───────── */

export const duration = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.round(h / 24)} days`;
};
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: MONITOR_TZ, dateStyle: "medium", timeStyle: "short" });
const pingLine = (p: Ping) => `${escapeHtml(p.target)} — ${p.ok ? `OK (${p.status})` : p.status ? `HTTP ${p.status}` : "no response"} in ${p.ms.toLocaleString()} ms`;

async function sendAlert(alert: NonNullable<Alert>, pings: Ping[]) {
  const { site } = await mailConfig();
  const link = `<p style="margin:20px 0 0"><a href="${escapeHtml(site)}/admin/monitor" style="color:#111;font-weight:600">Open the monitor →</a></p>`;
  if (alert.kind === "failing") {
    return notifyOwner(
      "🚨 Site check failing",
      `<p style="margin:0 0 12px;line-height:1.6">Every page check of <a href="${escapeHtml(site)}">${escapeHtml(site)}</a> has failed ${alert.failCount} times in a row (since ${escapeHtml(when(alert.since))}, ${escapeHtml(MONITOR_TZ)}).</p>
<ul style="margin:0;padding-left:18px;line-height:1.7;font-family:ui-monospace,Menlo,monospace;font-size:13px">${pings.map((p) => `<li>${pingLine(p)}</li>`).join("")}</ul>
<p style="margin:12px 0 0;color:#555;line-height:1.6">You'll get one more email when it's back up.</p>${link}`,
    );
  }
  return notifyOwner(
    "✅ Site is back up",
    `<p style="margin:0 0 12px;line-height:1.6"><a href="${escapeHtml(site)}">${escapeHtml(site)}</a> is responding again after about <strong>${escapeHtml(duration(alert.downMs))}</strong> of failed checks (from ${escapeHtml(when(alert.since))}).</p>
<ul style="margin:0;padding-left:18px;line-height:1.7;font-family:ui-monospace,Menlo,monospace;font-size:13px">${pings.map((p) => `<li>${pingLine(p)}</li>`).join("")}</ul>${link}`,
  );
}

/* ───────── scheduler hooks ───────── */

/** Stores one round of pings and handles down/up transitions. */
export async function recordUptime(pings: Ping[]): Promise<string> {
  if (!db) return "monitor: no database";
  if (!pings.length) return "monitor: no pings";
  const now = new Date();
  // One timestamp per round, so the pings of a check group together.
  await db.insert(schema.uptimeChecks).values(
    pings.map((p) => ({
      target: String(p.target).slice(0, 100) || "/",
      ok: Boolean(p.ok),
      status: Math.trunc(Number(p.status) || 0),
      ms: Math.min(2_147_483_647, Math.max(0, Math.round(Number(p.ms) || 0))),
      createdAt: now,
    })),
  );

  const { state, alert } = nextMonitorState(await readMonitorState(), pings, now);
  await writeMonitorState(state); // before emailing, so a slow/failed email never causes a repeat

  let note = "";
  if (alert) {
    if (process.env.NODE_ENV === "development") {
      note = ` · ${alert.kind} (no email from npm run dev)`;
    } else {
      try {
        note = (await sendAlert(alert, pings)) ? ` · emailed you (${alert.kind})` : ` · ${alert.kind} (Gmail not set up, no email)`;
      } catch (err) {
        note = ` · ${alert.kind} email failed: ${(err as Error).message}`;
      }
    }
  }
  const ok = pings.filter((p) => p.ok).length;
  const detail = pings.map((p) => `${p.target} ${p.ok ? `${p.ms}ms` : `FAIL ${p.status || "-"}`}`).join(", ");
  return `monitor: ${ok}/${pings.length} OK (${detail})${state.down ? " · DOWN" : ""}${state.slow ? " · slow" : ""}${note}`;
}

/** Daily cleanup: pings older than 30 days, security log older than 180 days. */
export async function pruneMonitor(): Promise<string> {
  if (!db) return "monitor: no database";
  const [checks, events] = await Promise.all([
    db.delete(schema.uptimeChecks).where(lt(schema.uptimeChecks.createdAt, new Date(Date.now() - KEEP_CHECKS_DAYS * DAY))),
    db.delete(schema.auditLog).where(lt(schema.auditLog.at, new Date(Date.now() - KEEP_AUDIT_DAYS * DAY))),
  ]);
  return `monitor: removed ${checks.rowCount ?? 0} uptime check(s) > ${KEEP_CHECKS_DAYS} d, ${events.rowCount ?? 0} audit event(s) > ${KEEP_AUDIT_DAYS} d`;
}

/* ───────── reading (admin page) ───────── */

export type CheckItem = { target: string; ok: boolean; status: number; ms: number };
export type CheckRound = { at: Date; items: CheckItem[]; state: "ok" | "partial" | "down"; ms: number };
export type Incident = { start: Date; end: Date | null; checks: number; outage: boolean; targets: string[] };

const pct = (ok: number, total: number) => (total ? (ok / total) * 100 : null);

/** An uptime % for display: "99.86%", "100%", or "—" before the first check (never the raw float). */
export const uptimeText = (p: number | null | undefined) =>
  p == null ? "—" : p >= 99.995 ? "100%" : `${p.toFixed(p >= 99 ? 2 : 1)}%`;

function toRounds(rows: { createdAt: Date; target: string; ok: boolean; status: number; ms: number }[]): CheckRound[] {
  const map = new Map<number, CheckItem[]>();
  for (const r of rows) {
    const k = r.createdAt.getTime();
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push({ target: r.target, ok: r.ok, status: r.status, ms: r.ms });
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, items]) => {
      const okItems = items.filter((i) => i.ok);
      return {
        at: new Date(t),
        items: items.sort((a, b) => a.target.localeCompare(b.target)),
        state: okItems.length === items.length ? "ok" : okItems.length ? "partial" : "down",
        ms: Math.round((okItems.length ? okItems : items).reduce((s, i) => s + i.ms, 0) / Math.max(1, (okItems.length ? okItems : items).length)),
      };
    });
}

/** Uptime %, latency, the last 24 h of checks and the incidents of the last 30 days. */
export async function getUptimeOverview() {
  if (!db) return null;
  const u = schema.uptimeChecks;
  const since30 = new Date(Date.now() - 30 * DAY);
  const since24 = new Date(Date.now() - DAY);
  const in24 = sql`${u.createdAt} >= ${since24}`;
  const in7 = sql`${u.createdAt} >= ${new Date(Date.now() - 7 * DAY)}`;

  const [[agg], recentRows, latestRows, incidentRes, state] = await Promise.all([
    db
      .select({
        total24: sql<number>`(count(*) filter (where ${in24}))::int`,
        ok24: sql<number>`(count(*) filter (where ${in24} and ${u.ok}))::int`,
        total7: sql<number>`(count(*) filter (where ${in7}))::int`,
        ok7: sql<number>`(count(*) filter (where ${in7} and ${u.ok}))::int`,
        total30: sql<number>`count(*)::int`,
        ok30: sql<number>`(count(*) filter (where ${u.ok}))::int`,
        avg24: sql<number | null>`round(avg(${u.ms}) filter (where ${in24} and ${u.ok}))::int`,
        p95: sql<number | null>`round((percentile_cont(0.95) within group (order by ${u.ms}) filter (where ${in24} and ${u.ok}))::numeric)::int`,
      })
      .from(u)
      .where(gte(u.createdAt, since30)),
    db
      .select({ createdAt: u.createdAt, target: u.target, ok: u.ok, status: u.status, ms: u.ms })
      .from(u)
      .where(gte(u.createdAt, since24))
      .orderBy(u.createdAt)
      .limit(1200), // ~288 rounds/day × 2 targets at the 5-minute tick; a hard cap for the chart
    db
      .select({ createdAt: u.createdAt, target: u.target, ok: u.ok, status: u.status, ms: u.ms })
      .from(u)
      .where(sql`${u.createdAt} = (select max(${u.createdAt}) from ${u})`),
    // Incidents = runs of consecutive rounds where at least one page failed (gaps-and-islands).
    db.execute<{ started: number; ended: number | null; checks: number; outage: boolean; targets: string | null }>(sql`
      with rounds as (
        select ${u.createdAt} as at, bool_and(${u.ok}) as all_ok, bool_or(${u.ok}) as any_ok,
               string_agg(${u.target}, ',') filter (where not ${u.ok}) as failed
        from ${u} where ${u.createdAt} >= ${since30}
        group by ${u.createdAt}
      ), marked as (
        select *, lead(at) over (order by at) as next_at,
               sum(case when all_ok then 1 else 0 end) over (order by at) as grp
        from rounds
      )
      select (extract(epoch from min(at)) * 1000)::float8 as started,
             (extract(epoch from (array_agg(next_at order by at desc))[1]) * 1000)::float8 as ended,
             count(*)::int as checks, bool_or(not any_ok) as outage, string_agg(failed, ',') as targets
      from marked where not all_ok
      group by grp order by min(at) desc limit 50`),
    readMonitorState(),
  ]);

  const incidents: Incident[] = incidentRes.rows.map((r) => ({
    start: new Date(Number(r.started)),
    end: r.ended === null ? null : new Date(Number(r.ended)),
    checks: Number(r.checks),
    outage: Boolean(r.outage),
    targets: [...new Set((r.targets ?? "").split(",").filter(Boolean))].sort(),
  }));
  const latest = toRounds(latestRows).at(-1) ?? null;

  return {
    /** Server time of this snapshot (for "x min ago"). */
    now: Date.now(),
    uptime: { day: pct(agg?.ok24 ?? 0, agg?.total24 ?? 0), week: pct(agg?.ok7 ?? 0, agg?.total7 ?? 0), month: pct(agg?.ok30 ?? 0, agg?.total30 ?? 0) },
    checks24: agg?.total24 ?? 0,
    avgMs: agg?.avg24 ?? null,
    p95Ms: agg?.p95 ?? null,
    rounds: toRounds(recentRows),
    latest,
    incidents,
    state,
  };
}

/* ───────── security ───────── */

/** 103.21.44.9 → 103.21.x.x · 2001:db8:85a3::1 → 2001:db8:x:x… — enough to recognise a network, not a person. */
export function maskIp(ip: string) {
  const v = (ip ?? "").trim();
  if (!v) return "—";
  if (v === "local" || v === "::1" || v.startsWith("127.") || v === "::ffff:127.0.0.1") return "local";
  const v4 = v.match(/(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.x.x`;
  if (v.includes(":")) return `${v.split(":").filter(Boolean).slice(0, 2).join(":")}:x:x…`;
  return "hidden";
}

/** "Chrome · Windows" from a user agent string. */
export function shortDevice(ua: string) {
  if (!ua) return "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl|bot|python|node/i.test(ua)
              ? "Script/bot"
              : "Other";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return [browser, os].filter(Boolean).join(" · ");
}

export type SecurityEvent = { id: string; at: Date; event: string; ok: boolean; ip: string; device: string; detail: string };

/** Sign-in / password activity from the audit log (IPs masked, user agents shortened). */
export async function getSecurityOverview() {
  if (!db) return null;
  const a = schema.auditLog;
  const in24 = sql`${a.at} >= ${new Date(Date.now() - DAY)}`;
  const isSecurity = or(like(a.event, "login%"), like(a.event, "password%"), eq(a.event, "logout"));

  const [[counts], [lastLogin], [lastPassword], events] = await Promise.all([
    db
      .select({
        fail24: sql<number>`(count(*) filter (where ${a.event} in ('login_fail', 'login_2fa_fail') and ${in24}))::int`,
        fail7: sql<number>`(count(*) filter (where ${a.event} in ('login_fail', 'login_2fa_fail')))::int`,
        locked7: sql<number>`(count(*) filter (where ${a.event} = 'login_locked'))::int`,
        pwFail7: sql<number>`(count(*) filter (where ${a.event} in ('password_change_fail', 'password_change_locked')))::int`,
      })
      .from(a)
      .where(gte(a.at, new Date(Date.now() - 7 * DAY))),
    db.select({ at: a.at, ip: a.ip, userAgent: a.userAgent }).from(a).where(eq(a.event, "login_ok")).orderBy(desc(a.at)).limit(1),
    db.select({ at: a.at }).from(a).where(eq(a.event, "password_changed")).orderBy(desc(a.at)).limit(1),
    db
      .select({ id: a.id, at: a.at, event: a.event, ok: a.ok, ip: a.ip, userAgent: a.userAgent, detail: a.detail })
      .from(a)
      .where(and(isSecurity, gte(a.at, new Date(Date.now() - 30 * DAY))))
      .orderBy(desc(a.at))
      .limit(200),
  ]);

  return {
    failed24: counts?.fail24 ?? 0,
    failed7: counts?.fail7 ?? 0,
    lockouts7: counts?.locked7 ?? 0,
    passwordFails7: counts?.pwFail7 ?? 0,
    lastLogin: lastLogin ? { at: lastLogin.at, ip: maskIp(lastLogin.ip), device: shortDevice(lastLogin.userAgent) } : null,
    lastPasswordChange: lastPassword?.at ?? null,
    events: events.map((e): SecurityEvent => ({ id: e.id, at: e.at, event: e.event, ok: e.ok, ip: maskIp(e.ip), device: shortDevice(e.userAgent), detail: e.detail })),
  };
}

