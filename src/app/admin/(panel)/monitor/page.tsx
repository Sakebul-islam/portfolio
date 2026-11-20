import { connection } from "next/server";
import { Activity, Clock, EyeOff, Gauge, KeyRound, LockKeyhole, Radio, ShieldAlert, ShieldCheck, Siren, Snail, UserCheck } from "lucide-react";
import { db } from "@/db";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import ResponseChart from "@/components/admin/monitor/ResponseChart";
import SecurityEvents from "@/components/admin/monitor/SecurityEvents";
import { MONITOR_TZ, duration, getSecurityOverview, getUptimeOverview } from "@/lib/features/monitor";

import { requireAdmin } from "@/lib/auth";
// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

const card = "rounded-2xl border border-line bg-ink-2 p-5 sm:p-6";
const tile = "rounded-xl border border-line bg-ink-2 p-5";

const fmtWhen = (d: Date) => d.toLocaleString("en-US", { timeZone: MONITOR_TZ, dateStyle: "medium", timeStyle: "short" });
function ago(d: Date, now: number) {
  const m = Math.round((now - d.getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}
const pctText = (p: number | null) => (p === null ? "—" : p >= 99.995 ? "100%" : `${p.toFixed(p >= 99 ? 2 : 1)}%`);
const msText = (ms: number | null) => (ms === null ? "—" : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);

export default async function MonitorPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db) return (<><PageHead title="Monitor" /><NoDb /></>);

  const [up, sec] = await Promise.all([getUptimeOverview(), getSecurityOverview()]);
  if (!up || !sec) return (<><PageHead title="Monitor" /><NoDb /></>);
  const { now } = up;
  const latest = up.latest;
  const stale = latest ? now - latest.at.getTime() > 15 * 60_000 : false;
  const status = !latest
    ? { text: "No data yet", cls: "border-line bg-ink-3 text-dim", dot: "bg-dim" }
    : latest.state === "down"
      ? { text: "Down", cls: "border-red-400/40 bg-red-400/10 text-red-300", dot: "bg-red-400" }
      : latest.state === "partial"
        ? { text: "Partly down", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300", dot: "bg-amber-400" }
        : { text: "Up", cls: "border-volt/40 bg-volt/10 text-volt", dot: "bg-volt" };
  const failingNow = latest?.items.filter((i) => !i.ok) ?? [];

  return (
    <>
      <PageHead title="Monitor" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        Every 5 minutes the scheduler opens your homepage and <code className="text-paper">/blog</code> and records whether they answered and how
        fast. On the live site that&apos;s the Netlify scheduled function; on your computer it runs every 5 minutes while{" "}
        <code className="text-paper">npm run dev</code> is running. If every page fails twice in a row you get one email, and another when it&apos;s
        back up.
      </p>

      {/* ───────── Uptime ───────── */}
      <h2 className="mb-4 flex items-center gap-2 text-lg font-medium">
        <Activity className="size-5 text-volt" /> Uptime
      </h2>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
        <section className={`${card} relative overflow-hidden`}>
          <div aria-hidden className={`absolute -top-24 -right-24 size-56 rounded-full blur-3xl ${latest?.state === "ok" ? "bg-volt/10" : latest ? "bg-red-400/10" : ""}`} />
          <p className="label">Current status</p>
          <p className={`relative mt-3 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-lg font-medium ${status.cls}`}>
            <span className={`size-2.5 rounded-full ${status.dot} ${latest?.state === "ok" ? "animate-pulse" : ""}`} /> {status.text}
          </p>
          {latest ? (
            <p className="relative mt-3 text-sm text-dim">
              Last check <span className="text-paper">{ago(latest.at, now)}</span> · {fmtWhen(latest.at)}
            </p>
          ) : (
            <p className="relative mt-3 text-sm text-dim">The first check is recorded within 5 minutes of the scheduler running.</p>
          )}
          {failingNow.length > 0 && (
            <ul className="relative mt-3 space-y-1 font-mono text-xs text-red-300">
              {failingNow.map((i) => (
                <li key={i.target}>
                  {i.target} — {i.status ? `HTTP ${i.status}` : "no response"}
                </li>
              ))}
            </ul>
          )}
          {up.state.down && up.state.since && (
            <p className="relative mt-2 text-xs text-dim">
              Failing since {fmtWhen(new Date(up.state.since))} ({duration(now - Date.parse(up.state.since))})
              {up.state.alertedAt ? " · you were emailed" : ""}
            </p>
          )}
          {up.state.slow && (
            <p className="relative mt-3 flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">
              <Snail className="size-3.5 shrink-0" /> Slow: pages took over 5 s on average in the last checks
              {up.state.slowSince ? ` (since ${fmtWhen(new Date(up.state.slowSince))})` : ""}.
            </p>
          )}
          {(stale || !latest) && (
            <p className="relative mt-4 flex gap-2 rounded-lg border border-line bg-ink/60 p-3 text-xs leading-relaxed text-dim">
              <Radio className="mt-0.5 size-3.5 shrink-0 text-volt" />
              {latest ? `No check for ${duration(now - latest.at.getTime())}. ` : ""}
              Checks come from the scheduler: the live site after you deploy, or this computer while <code>npm run dev</code> is running.
            </p>
          )}
        </section>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {[
            ["Uptime · 24 h", pctText(up.uptime.day)],
            ["Uptime · 7 days", pctText(up.uptime.week)],
            ["Uptime · 30 days", pctText(up.uptime.month)],
          ].map(([label, value]) => (
            <div key={label} className={tile}>
              <p className="text-sm text-dim">{label}</p>
              <p className="mt-3 text-3xl font-medium tracking-tight">{value}</p>
              <p className="mt-1 text-xs text-dim">successful page checks</p>
            </div>
          ))}
          <div className={tile}>
            <p className="flex items-center justify-between text-sm text-dim">
              Avg response <Gauge className="size-4" />
            </p>
            <p className="mt-3 text-3xl font-medium tracking-tight">{msText(up.avgMs)}</p>
            <p className="mt-1 text-xs text-dim">last 24 h</p>
          </div>
          <div className={tile}>
            <p className="flex items-center justify-between text-sm text-dim">
              p95 response <Clock className="size-4" />
            </p>
            <p className="mt-3 text-3xl font-medium tracking-tight">{msText(up.p95Ms)}</p>
            <p className="mt-1 text-xs text-dim">95% of checks were faster</p>
          </div>
          <div className={tile}>
            <p className="flex items-center justify-between text-sm text-dim">
              Checks <Activity className="size-4" />
            </p>
            <p className="mt-3 text-3xl font-medium tracking-tight">{up.checks24.toLocaleString()}</p>
            <p className="mt-1 text-xs text-dim">page checks in 24 h</p>
          </div>
        </div>
      </div>

      <section className={`${card} mt-4`}>
        <h3 className="mb-1 text-base font-medium">Response time · last 24 hours</h3>
        <p className="mb-4 text-xs text-dim">One bar per check (average of the pages that answered). Hover for details.</p>
        {up.rounds.length ? (
          <ResponseChart
            start={now - 86_400_000}
            end={now}
            points={up.rounds.map((r) => ({ t: r.at.getTime(), when: fmtWhen(r.at), ms: r.ms, state: r.state, items: r.items }))}
          />
        ) : (
          <p className="rounded-lg border border-dashed border-line px-4 py-10 text-center text-sm text-dim">No checks in the last 24 hours yet.</p>
        )}
      </section>

      <section className={`${card} mt-4`}>
        <h3 className="flex items-center gap-2 text-base font-medium">
          <Siren className="size-4 text-red-300" /> Incidents · last 30 days
        </h3>
        <p className="mt-1 mb-3 text-xs text-dim">Back-to-back checks where at least one page failed. Times are when the scheduler noticed (±5 min).</p>
        {up.incidents.length ? (
          <ul className="divide-y divide-line">
            {up.incidents.map((i) => (
              <li key={i.start.getTime()} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                <span
                  className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${
                    i.end === null
                      ? "border-red-400/40 bg-red-400/10 text-red-300"
                      : i.outage
                        ? "border-red-400/30 text-red-300"
                        : "border-amber-400/30 text-amber-300"
                  }`}
                >
                  {i.end === null ? "Ongoing" : i.outage ? "Outage" : "Partial"}
                </span>
                <span className="min-w-0 flex-1">
                  {fmtWhen(i.start)} → {i.end ? fmtWhen(i.end) : <span className="text-red-300">now</span>}
                  <span className="block text-xs text-dim">
                    {i.targets.join(", ") || "all pages"} · {i.checks} failed check{i.checks === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="font-mono text-xs text-dim">{duration((i.end?.getTime() ?? now) - i.start.getTime())}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 rounded-lg border border-dashed border-line px-4 py-6 text-sm text-dim">
            <ShieldCheck className="size-4 text-volt" /> No incidents recorded in the last 30 days.
          </p>
        )}
      </section>

      {/* ───────── Security ───────── */}
      <h2 className="mt-12 mb-4 flex items-center gap-2 text-lg font-medium">
        <LockKeyhole className="size-5 text-volt" /> Security
      </h2>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className={tile}>
          <p className="flex items-center justify-between text-sm text-dim">
            Failed sign-ins <ShieldAlert className={`size-4 ${sec.failed24 ? "text-amber-300" : ""}`} />
          </p>
          <p className="mt-3 text-3xl font-medium tracking-tight">
            {sec.failed24} <span className="text-base text-dim">/ {sec.failed7}</span>
          </p>
          <p className="mt-1 text-xs text-dim">last 24 h / 7 days</p>
        </div>
        <div className={tile}>
          <p className="flex items-center justify-between text-sm text-dim">
            Lockouts <LockKeyhole className={`size-4 ${sec.lockouts7 ? "text-red-300" : ""}`} />
          </p>
          <p className="mt-3 text-3xl font-medium tracking-tight">{sec.lockouts7}</p>
          <p className="mt-1 text-xs text-dim">sign-in blocked after too many tries · 7 days</p>
        </div>
        <div className={tile}>
          <p className="flex items-center justify-between text-sm text-dim">
            Last sign-in <UserCheck className="size-4" />
          </p>
          {sec.lastLogin ? (
            <>
              <p className="mt-3 truncate text-xl font-medium tracking-tight" title={fmtWhen(sec.lastLogin.at)}>
                {ago(sec.lastLogin.at, now)}
              </p>
              <p className="mt-1 truncate text-xs text-dim">
                <span className="font-mono">{sec.lastLogin.ip}</span>
                {sec.lastLogin.device ? ` · ${sec.lastLogin.device}` : ""}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-dim">No successful sign-in recorded.</p>
          )}
        </div>
        <div className={tile}>
          <p className="flex items-center justify-between text-sm text-dim">
            Password <KeyRound className="size-4" />
          </p>
          <p className="mt-3 truncate text-xl font-medium tracking-tight">
            {sec.lastPasswordChange ? sec.lastPasswordChange.toLocaleDateString("en-US", { timeZone: MONITOR_TZ, dateStyle: "medium" }) : "Not changed yet"}
          </p>
          <p className="mt-1 text-xs text-dim">
            last changed{sec.passwordFails7 ? ` · ${sec.passwordFails7} failed attempt${sec.passwordFails7 === 1 ? "" : "s"} this week` : ""}
          </p>
        </div>
      </div>

      <section className={`${card} mt-4 pb-6`}>
        <h3 className="text-base font-medium">Recent security events</h3>
        <p className="mt-1 mb-4 text-xs text-dim">Sign-ins, sign-outs and password changes in the last 30 days. IP addresses are partly hidden.</p>
        <SecurityEvents
          rows={sec.events.map((e) => ({ id: e.id, event: e.event, ok: e.ok, ip: e.ip, device: e.device, detail: e.detail, when: fmtWhen(e.at), ago: ago(e.at, now) }))}
        />
      </section>

      <p className="mt-4 mb-16 flex gap-2 text-xs leading-relaxed text-dim">
        <EyeOff className="mt-0.5 size-3.5 shrink-0" />
        Hidden admin: anyone who isn&apos;t signed in gets the normal 404 page on /admin, so the admin area doesn&apos;t advertise itself. 5 wrong
        passwords from one network locks sign-in for 15 minutes.
      </p>
    </>
  );
}
