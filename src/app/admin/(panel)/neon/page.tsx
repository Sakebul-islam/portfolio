import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowUpRight,
  CircleAlert,
  Cpu,
  Database,
  GitBranch,
  HardDrive,
  FolderTree,
  KeyRound,
  Network,
  Plug,
  Server,
  Table2,
  Timer,
} from "lucide-react";
import { NoDb, PageHead } from "@/components/admin/PageHead";
import { requireAdmin } from "@/lib/auth";
import {
  DB_ALERT_AT,
  DB_TRANSFER_LIMIT,
  formatBytes,
} from "@/lib/features/db-usage";
import { getNeonOverview } from "@/lib/features/neon";
import { db } from "@/db";

// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

const card = "rounded-2xl border border-line bg-ink-2 p-5 sm:p-6";
const tile = "rounded-xl border border-line bg-ink-2 p-5";
const TZ = "Asia/Dhaka";

const fmtDate = (iso: string | null, time = false) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        timeZone: TZ,
        dateStyle: "medium",
        ...(time ? { timeStyle: "short" } : {}),
      })
    : "—";
const hours = (s: number) =>
  s >= 3600 ? `${(s / 3600).toFixed(1)} h` : `${Math.round(s / 60)} min`;
const cu = (min: number | null, max: number | null) =>
  min == null && max == null
    ? "—"
    : min === max
      ? `${min} CU`
      : `${min ?? "?"}–${max ?? "?"} CU`;
const region = (id: string) =>
  id.replace(/^aws-|^azure-/, "").toUpperCase() || "—";

function ago(iso: string | null, now: number) {
  if (!iso) return "—";
  const m = Math.round((now - Date.parse(iso)) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

function State({ state }: { state: string }) {
  const on = state === "active" || state === "ready" || state === "running";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${
        on
          ? "border-volt/40 bg-volt/10 text-volt"
          : "border-line bg-ink-3 text-dim"
      }`}
    >
      <span className={`size-1.5 rounded-full ${on ? "bg-volt" : "bg-dim"}`} />
      {state || "unknown"}
    </span>
  );
}

const projectHref = (id: string, ours: boolean) =>
  ours ? "/admin/neon" : `/admin/neon?project=${encodeURIComponent(id)}`;

export default async function NeonPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  if (!db)
    return (
      <>
        <PageHead title="Neon database" />
        <NoDb />
      </>
    );

  const wanted = [(await searchParams).project].flat()[0];
  const o = await getNeonOverview(
    typeof wanted === "string" ? wanted.slice(0, 80) : undefined,
  );
  const { now } = o;
  const p = o.project;
  const share = p ? p.dataTransferBytes / DB_TRANSFER_LIMIT : 0;
  const barColor =
    share >= DB_ALERT_AT
      ? "bg-red-400"
      : share >= 0.5
        ? "bg-amber-400"
        : "bg-volt";
  const totalRows = o.db?.tables.reduce((n, t) => n + t.rows, 0) ?? 0;

  return (
    <>
      <PageHead title="Neon database">
        {p && (
          <a
            href={`https://console.neon.tech/app/projects/${encodeURIComponent(p.id)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm transition hover:border-volt/50 hover:text-volt"
          >
            Open in Neon <ArrowUpRight className="size-4" />
          </a>
        )}
      </PageHead>
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        Usage and project details come from Neon&apos;s API; table sizes and row
        counts come from the database itself. Neon&apos;s free plan allows{" "}
        {formatBytes(DB_TRANSFER_LIMIT)} of data transfer a month. Past that,
        every query is refused until the period resets.
      </p>

      {!o.configured && (
        <section className={`${card} mb-6 flex flex-wrap items-start gap-4`}>
          <KeyRound className="mt-0.5 size-5 shrink-0 text-volt" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">Add a Neon API key to see usage</p>
            <p className="mt-1 text-dim">
              In Neon, open Account settings → API keys → Create new API key,
              then save it in Settings → Neon database. Until then, only the
              database section below is shown.
            </p>
          </div>
          <Link
            href="/admin/settings"
            className="inline-flex h-9 items-center rounded-lg bg-volt px-4 text-sm font-medium text-ink"
          >
            Open Settings
          </Link>
        </section>
      )}
      {o.apiError && (
        <p className="mb-6 flex gap-2 rounded-xl border border-red-400/30 bg-red-400/5 p-4 text-sm text-red-200">
          <CircleAlert className="mt-0.5 size-4 shrink-0" /> {o.apiError}
        </p>
      )}

      {/* ───────── Project switcher ───────── */}
      {o.projects.length > 1 && (
        <nav aria-label="Neon projects" className="mb-6 flex flex-wrap gap-2">
          {o.projects.map((x) => {
            const on = p?.id === x.id;
            const over = x.dataTransferBytes >= DB_TRANSFER_LIMIT;
            return (
              <Link
                key={x.id}
                href={projectHref(x.id, x.isOurs)}
                aria-current={on ? "page" : undefined}
                className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition ${
                  on
                    ? "border-volt/50 bg-volt/10 text-paper"
                    : "border-line text-dim hover:border-paper/30 hover:text-paper"
                }`}
              >
                {x.name}
                {x.isOurs && (
                  <span className="rounded bg-volt/15 px-1.5 py-0.5 text-[10px] text-volt">
                    this site
                  </span>
                )}
                {over && (
                  <span
                    className="size-1.5 rounded-full bg-red-400"
                    title="Over this period's transfer limit"
                  />
                )}
              </Link>
            );
          })}
        </nav>
      )}
      {p && !o.selectedIsOurs && (
        <p className="mb-6 flex gap-2 rounded-xl border border-line bg-ink-2 p-4 text-sm text-dim">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
          You&apos;re viewing <span className="text-paper">{p.name}</span>,
          which this site isn&apos;t connected to. Usage, endpoints and branches
          come from Neon; table details are only shown for the site&apos;s own
          database.
        </p>
      )}

      <div className="space-y-6 pb-24">
        {p && (
          <>
            {/* ───────── Data transfer ───────── */}
            <section className={`${card} relative overflow-hidden`}>
              <div
                aria-hidden
                className={`absolute -top-24 -right-24 size-56 rounded-full blur-3xl ${share >= DB_ALERT_AT ? "bg-red-400/10" : "bg-volt/10"}`}
              />
              <p className="label flex items-center gap-2">
                <Network className="size-3.5" /> Data transfer this period
              </p>
              <p className="relative mt-3 text-3xl font-medium tracking-tight">
                {formatBytes(p.dataTransferBytes)}{" "}
                <span className="text-lg text-dim">
                  / {formatBytes(DB_TRANSFER_LIMIT)}
                </span>
              </p>
              <div
                className="relative mt-4 h-2.5 overflow-hidden rounded-full bg-ink-3"
                role="progressbar"
                aria-valuenow={Math.round(share * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`h-full rounded-full ${barColor}`}
                  style={{ width: `${Math.min(100, share * 100).toFixed(1)}%` }}
                />
              </div>
              <p className="relative mt-3 text-sm text-dim">
                {(share * 100).toFixed(1)}% used · period{" "}
                {fmtDate(p.periodStart)} – {fmtDate(p.periodEnd)}
                {share >= DB_ALERT_AT ? " · you get an email past 80%" : ""}
              </p>
              <p className="relative mt-2 text-xs text-dim">
                Neon updates these counters with a delay (often several hours),
                so a new project or today&apos;s use can still show 0.
              </p>
            </section>

            {/* ───────── Usage tiles ───────── */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                {
                  label: "Compute time",
                  value: hours(p.computeTimeSeconds),
                  note: "CU-hours this period",
                  Icon: Cpu,
                },
                {
                  label: "Active time",
                  value: hours(p.activeTimeSeconds),
                  note: "compute was running",
                  Icon: Timer,
                },
                {
                  label: "Data size",
                  value: formatBytes(p.storageBytes),
                  note: "data across all branches",
                  Icon: HardDrive,
                },
                o.selectedIsOurs
                  ? {
                      label: "Connections",
                      value: o.db ? String(o.db.connections) : "—",
                      note: "open right now",
                      Icon: Plug,
                    }
                  : {
                      label: "Databases",
                      value: String(
                        o.branches.reduce((n, b) => n + b.databases.length, 0),
                      ),
                      note: "across all branches",
                      Icon: Plug,
                    },
              ].map(({ label, value, note, Icon }) => (
                <div key={label} className={tile}>
                  <p className="flex items-center justify-between text-sm text-dim">
                    {label} <Icon className="size-4" />
                  </p>
                  <p className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">
                    {value}
                  </p>
                  <p className="mt-1 text-xs text-dim">{note}</p>
                </div>
              ))}
            </div>

            {/* ───────── Project ───────── */}
            <section className={card}>
              <h2 className="mb-4 flex items-center gap-2 font-medium">
                <Server className="size-4 text-volt" /> Project
              </h2>
              <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ["Name", p.name],
                  ["Project ID", p.id],
                  ["Plan", p.plan ? p.plan.replace(/_/g, " ") : "—"],
                  ["Region", region(p.regionId)],
                  ["Postgres", p.pgVersion ? `v${p.pgVersion}` : "—"],
                  ["Created", fmtDate(p.createdAt)],
                  ["Compute size", cu(p.minCu, p.maxCu)],
                  ["Last active", ago(p.lastActiveAt, now)],
                  ["CPU used", hours(p.cpuUsedSec)],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between gap-4 border-b border-line/60 pb-2"
                  >
                    <dt className="text-dim">{k}</dt>
                    <dd className="truncate font-mono text-xs leading-5 text-paper">
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* ───────── Compute + branches ───────── */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section className={card}>
                <h2 className="mb-4 flex items-center gap-2 font-medium">
                  <Cpu className="size-4 text-volt" /> Compute endpoints
                </h2>
                <ul className="divide-y divide-line text-sm">
                  {o.endpoints.map((e) => (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs">
                          {e.id}
                          {e.isOurs && (
                            <span className="ml-2 rounded bg-volt/10 px-1.5 py-0.5 text-[10px] text-volt">
                              this site
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-xs text-dim">
                          {e.type.replace("_", "-")} · {cu(e.minCu, e.maxCu)} ·
                          pooler {e.pooler ? "on" : "off"}
                          {e.suspendSeconds
                            ? ` · sleeps after ${Math.round(e.suspendSeconds / 60)} min`
                            : ""}{" "}
                          · active {ago(e.lastActive, now)}
                        </p>
                      </div>
                      <State state={e.state} />
                    </li>
                  ))}
                  {!o.endpoints.length && (
                    <li className="py-3 text-dim">No endpoints.</li>
                  )}
                </ul>
              </section>

              <section className={card}>
                <h2 className="mb-4 flex items-center gap-2 font-medium">
                  <GitBranch className="size-4 text-volt" /> Branches
                </h2>
                <ul className="divide-y divide-line text-sm">
                  {o.branches.map((b) => (
                    <li
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate">
                          {b.name}
                          {b.isDefault && (
                            <span className="ml-2 rounded bg-volt/10 px-1.5 py-0.5 text-[10px] text-volt">
                              default
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-xs text-dim">
                          created {fmtDate(b.createdAt)}
                          {b.logicalSize != null
                            ? ` · ${formatBytes(b.logicalSize)}`
                            : ""}
                          {b.databases.length
                            ? ` · database${b.databases.length === 1 ? "" : "s"}: ${b.databases.join(", ")}`
                            : ""}
                          {b.dataTransferBytes != null
                            ? ` · ${formatBytes(b.dataTransferBytes)} transfer`
                            : ""}
                        </p>
                      </div>
                      <State state={b.state} />
                    </li>
                  ))}
                  {!o.branches.length && (
                    <li className="py-3 text-dim">No branches.</li>
                  )}
                </ul>
              </section>
            </div>
          </>
        )}

        {/* ───────── All projects ───────── */}
        {o.projects.length > 1 && (
          <section className={card}>
            <h2 className="mb-1 flex items-center gap-2 font-medium">
              <FolderTree className="size-4 text-volt" /> All projects in your
              Neon account
            </h2>
            <p className="mb-4 text-sm text-dim">
              Each project has its own 5 GB of transfer a month, so an old
              database&apos;s use doesn&apos;t count here.
            </p>
            <ul className="divide-y divide-line text-sm">
              {o.projects.map((x) => {
                const s2 = x.dataTransferBytes / DB_TRANSFER_LIMIT;
                return (
                  <li key={x.id}>
                    <Link
                      href={projectHref(x.id, x.isOurs)}
                      className={`-mx-2 grid gap-2 rounded-lg px-2 py-3 transition hover:bg-ink-3/60 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center sm:gap-6 ${
                        p?.id === x.id ? "bg-ink-3/40" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate">
                          {x.name}
                          {x.isOurs && (
                            <span className="ml-2 rounded bg-volt/10 px-1.5 py-0.5 text-[10px] text-volt">
                              this site
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-dim">
                          {x.id} · created {fmtDate(x.createdAt)}
                        </p>
                      </div>
                      <div>
                        <p
                          className={`text-right text-xs tabular-nums ${s2 >= 1 ? "text-red-300" : s2 >= DB_ALERT_AT ? "text-amber-300" : "text-dim"}`}
                        >
                          {formatBytes(x.dataTransferBytes)} /{" "}
                          {formatBytes(DB_TRANSFER_LIMIT)}
                          {s2 >= 1 ? " · over the limit" : ""}
                        </p>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-3">
                          <div
                            className={`h-full rounded-full ${s2 >= DB_ALERT_AT ? "bg-red-400" : s2 >= 0.5 ? "bg-amber-400" : "bg-volt/70"}`}
                            style={{
                              width: `${Math.min(100, s2 * 100).toFixed(1)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* ───────── Database (SQL) — only the site's own database can be queried ───────── */}
        {o.selectedIsOurs && (
          <section className={card}>
            <h2 className="mb-1 flex items-center gap-2 font-medium">
              <Database className="size-4 text-volt" /> Database
            </h2>
            {o.db ? (
              <>
                <p className="mb-5 text-sm text-dim">
                  <span className="font-mono text-xs text-paper">
                    {o.db.name}
                  </span>{" "}
                  on{" "}
                  <span className="font-mono text-xs text-paper">
                    {o.dbHost}
                  </span>{" "}
                  · Postgres {o.db.version.split(" ")[0]} ·{" "}
                  {formatBytes(o.db.bytes)} · {o.db.connections} open connection
                  {o.db.connections === 1 ? "" : "s"}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-dim">
                        <th className="py-2 pr-4 font-normal">
                          <span className="inline-flex items-center gap-1.5">
                            <Table2 className="size-3.5" /> Table
                          </span>
                        </th>
                        <th className="py-2 pr-4 text-right font-normal">
                          Rows
                        </th>
                        <th className="py-2 pr-4 text-right font-normal">
                          Size
                        </th>
                        <th
                          className="w-1/3 py-2 font-normal"
                          aria-label="Share of database size"
                        />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {o.db.tables.map((t) => (
                        <tr key={t.name}>
                          <td className="py-2.5 pr-4 font-mono text-xs">
                            {t.name}
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums">
                            {t.rows.toLocaleString()}
                          </td>
                          <td className="py-2.5 pr-4 text-right tabular-nums text-dim">
                            {formatBytes(t.bytes)}
                          </td>
                          <td className="py-2.5">
                            <div className="h-1.5 rounded-full bg-ink-3">
                              <div
                                className="h-full rounded-full bg-volt/70"
                                style={{
                                  width: `${o.db && o.db.bytes ? Math.max(1, (t.bytes / o.db.bytes) * 100).toFixed(1) : 0}%`,
                                }}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-line text-xs text-dim">
                        <td className="py-2 pr-4">
                          {o.db.tables.length} tables
                        </td>
                        <td className="py-2 pr-4 text-right tabular-nums">
                          {totalRows.toLocaleString()}
                        </td>
                        <td className="py-2 pr-4 text-right tabular-nums">
                          {formatBytes(
                            o.db.tables.reduce((n, t) => n + t.bytes, 0),
                          )}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            ) : (
              <p className="mt-2 flex gap-2 text-sm text-red-200">
                <CircleAlert className="mt-0.5 size-4 shrink-0" /> Couldn&apos;t
                read the database: {o.dbError}
              </p>
            )}
          </section>
        )}
      </div>
    </>
  );
}
