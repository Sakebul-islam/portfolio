import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getSetting } from "@/lib/settings";

/**
 * Admin → Neon database.
 *
 * Two sources, both read-only:
 *  - Neon's public API (needs an API key in Settings → Neon database). On the free plan the project-details call
 *    returns this billing period's totals: data transfer, compute, active time, written data and storage.
 *  - SQL on the database itself: size, Postgres version, connections and every table's rows and size.
 */

const API = "https://console.neon.tech/api/v2";

export type NeonProject = {
  id: string;
  name: string;
  regionId: string;
  pgVersion: number | null;
  createdAt: string | null;
  plan: string;
  periodStart: string | null;
  periodEnd: string | null;
  dataTransferBytes: number;
  writtenDataBytes: number;
  computeTimeSeconds: number;
  activeTimeSeconds: number;
  cpuUsedSec: number;
  /** Branch data size (logical size); Neon's free plan leaves its own storage counter at 0. */
  storageBytes: number;
  lastActiveAt: string | null;
  /** When Neon last refreshed this project's usage counters — they lag behind real use. */
  updatedAt: string | null;
  minCu: number | null;
  maxCu: number | null;
};

export type NeonEndpoint = {
  id: string;
  type: string;
  state: string;
  branchId: string;
  minCu: number | null;
  maxCu: number | null;
  suspendSeconds: number | null;
  lastActive: string | null;
  pooler: boolean;
  isOurs: boolean;
};

export type NeonBranch = {
  id: string;
  name: string;
  isDefault: boolean;
  state: string;
  createdAt: string | null;
  logicalSize: number | null;
  dataTransferBytes: number | null;
  /** Postgres databases on this branch (usually just "neondb"). */
  databases: string[];
};

/** Every project in the same Neon organization, with this period's transfer (each has its own 5 GB). */
export type NeonOtherProject = { id: string; name: string; createdAt: string | null; dataTransferBytes: number; updatedAt: string | null; isOurs: boolean };

export type DbTable = { name: string; rows: number; bytes: number };
export type DbStats = { name: string; bytes: number; version: string; connections: number; tables: DbTable[] };

export type NeonOverview = {
  configured: boolean;
  apiError?: string;
  project?: NeonProject;
  endpoints: NeonEndpoint[];
  branches: NeonBranch[];
  projects: NeonOtherProject[];
  /** True when the shown project is the one this site is connected to (table details only exist for it). */
  selectedIsOurs: boolean;
  dbHost: string;
  db?: DbStats;
  dbError?: string;
  /** When this overview was read (ms) — for "x min ago" labels. */
  now: number;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const numOrNull = (v: unknown) => (v == null || v === "" ? null : num(v));
const str = (v: unknown) => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Host of DATABASE_URL without the "-pooler" part — the same host Neon reports for the compute endpoint. */
export function databaseHost() {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname.replace("-pooler.", ".");
  } catch {
    return "";
  }
}

async function neonApi<T>(key: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    if (res.status === 401) throw new Error("Neon rejected the API key (401). Create a new key and save it in Settings → Neon database.");
    throw new Error(body.message ? `Neon API: ${body.message} (HTTP ${res.status})` : `Neon API error (HTTP ${res.status})`);
  }
  return (await res.json()) as T;
}

type RawEndpoint = Record<string, unknown> & { host?: string; project_id?: string };

/** The project whose compute endpoint serves DATABASE_URL (remembered for the life of the server process). */
let resolved: { host: string; id: string } | null = null;
async function resolveProjectId(key: string, host: string): Promise<string> {
  const saved = (await getSetting("neon.projectId")).trim();
  if (saved) return saved;
  if (resolved && resolved.host === host) return resolved.id;
  // Projects live in organizations; personal keys must name the org when listing them.
  const { organizations = [] } = await neonApi<{ organizations?: { id: string }[] }>(key, "/users/me/organizations").catch(() => ({
    organizations: [] as { id: string }[],
  }));
  const lists = organizations.length
    ? await Promise.all(
        organizations.map((o) => neonApi<{ projects: { id: string }[] }>(key, `/projects?limit=100&org_id=${encodeURIComponent(o.id)}`)),
      )
    : [await neonApi<{ projects: { id: string }[] }>(key, "/projects?limit=100")];
  const projects = lists.flatMap((l) => l.projects);
  for (const p of projects) {
    const { endpoints } = await neonApi<{ endpoints: RawEndpoint[] }>(key, `/projects/${encodeURIComponent(p.id)}/endpoints`);
    if (endpoints.some((e) => e.host === host)) {
      resolved = { host, id: p.id };
      return p.id;
    }
  }
  if (projects.length === 1) return projects[0].id;
  throw new Error("Couldn't find the Neon project behind DATABASE_URL with this API key. Paste the project ID in Settings → Neon database.");
}

/** This period's data transfer straight from Neon, or null when the API isn't set up or fails. */
export async function neonTransferBytes(): Promise<{ bytes: number; periodStart: string | null; periodEnd: string | null } | null> {
  const key = (await getSetting("neon.apiKey")).trim();
  const host = databaseHost();
  if (!key || !host) return null;
  try {
    const id = await resolveProjectId(key, host);
    const { project } = await neonApi<{ project: Record<string, unknown> }>(key, `/projects/${encodeURIComponent(id)}`);
    return {
      bytes: num(project.data_transfer_bytes),
      periodStart: strOrNull(project.consumption_period_start),
      periodEnd: strOrNull(project.consumption_period_end),
    };
  } catch {
    return null;
  }
}

type RawProject = Record<string, unknown>;

function toProject(p: RawProject, branches: Record<string, unknown>[]): NeonProject {
  const owner = (p.owner ?? {}) as Record<string, unknown>;
  const defaults = (p.default_endpoint_settings ?? {}) as Record<string, unknown>;
  return {
    id: str(p.id),
    name: str(p.name),
    regionId: str(p.region_id),
    pgVersion: numOrNull(p.pg_version),
    createdAt: strOrNull(p.created_at),
    plan: str(owner.subscription_type),
    periodStart: strOrNull(p.consumption_period_start),
    periodEnd: strOrNull(p.consumption_period_end),
    dataTransferBytes: num(p.data_transfer_bytes),
    writtenDataBytes: num(p.written_data_bytes),
    computeTimeSeconds: num(p.compute_time_seconds),
    activeTimeSeconds: num(p.active_time_seconds),
    cpuUsedSec: num(p.cpu_used_sec),
    storageBytes: num(p.synthetic_storage_size) || branches.reduce((n, b) => n + num(b.logical_size), 0),
    lastActiveAt: strOrNull(p.compute_last_active_at),
    updatedAt: strOrNull(p.updated_at),
    minCu: numOrNull(defaults.autoscaling_limit_min_cu),
    maxCu: numOrNull(defaults.autoscaling_limit_max_cu),
  };
}

/**
 * Details for one project — the one this site uses, or `wanted` when it's another project in the same
 * Neon organization — plus the list of every project there.
 */
async function apiOverview(key: string, host: string, wanted?: string) {
  const ourId = await resolveProjectId(key, host);
  const { project: ours } = await neonApi<{ project: RawProject }>(key, `/projects/${encodeURIComponent(ourId)}`);

  // Every project in the organization (e.g. the old database), each with its own transfer counter.
  const orgId = str(ours.org_id);
  let raw: RawProject[] = [ours];
  if (orgId) {
    const list = await neonApi<{ projects: { id: string }[] }>(key, `/projects?limit=20&org_id=${encodeURIComponent(orgId)}`).catch(() => ({ projects: [] }));
    const details = await Promise.all(
      list.projects.map((x) =>
        x.id === ourId
          ? Promise.resolve({ project: ours })
          : neonApi<{ project: RawProject }>(key, `/projects/${encodeURIComponent(x.id)}`).catch(() => null),
      ),
    );
    const found = details.filter((d): d is { project: RawProject } => Boolean(d)).map((d) => d.project);
    if (found.length) raw = found;
  }
  const projects: NeonOtherProject[] = raw
    .map((x) => ({
      id: str(x.id),
      name: str(x.name),
      createdAt: strOrNull(x.created_at),
      dataTransferBytes: num(x.data_transfer_bytes),
      updatedAt: strOrNull(x.updated_at),
      isOurs: x.id === ourId,
    }))
    .sort((a, b) => Number(b.isOurs) - Number(a.isOurs) || b.dataTransferBytes - a.dataTransferBytes);

  // Only projects from that list can be opened — never an arbitrary id from the URL.
  const selected = raw.find((x) => x.id === wanted) ?? ours;
  const id = str(selected.id);
  const enc = encodeURIComponent(id);
  const [{ endpoints }, { branches }] = await Promise.all([
    neonApi<{ endpoints: RawEndpoint[] }>(key, `/projects/${enc}/endpoints`),
    neonApi<{ branches: Record<string, unknown>[] }>(key, `/projects/${enc}/branches`),
  ]);
  const databases = await Promise.all(
    branches.map((b) =>
      neonApi<{ databases: { name: string }[] }>(key, `/projects/${enc}/branches/${encodeURIComponent(str(b.id))}/databases`)
        .then((r) => r.databases.map((d) => d.name))
        .catch(() => [] as string[]),
    ),
  );

  return {
    project: toProject(selected, branches),
    selectedIsOurs: id === ourId,
    projects,
    endpoints: endpoints.map(
      (e): NeonEndpoint => ({
        id: str(e.id),
        type: str(e.type),
        state: str(e.current_state),
        branchId: str(e.branch_id),
        minCu: numOrNull(e.autoscaling_limit_min_cu),
        maxCu: numOrNull(e.autoscaling_limit_max_cu),
        suspendSeconds: numOrNull(e.suspend_timeout_seconds),
        lastActive: strOrNull(e.last_active),
        pooler: e.pooler_enabled === true,
        isOurs: e.host === host,
      }),
    ),
    branches: branches.map(
      (b, i): NeonBranch => ({
        id: str(b.id),
        name: str(b.name),
        isDefault: b.default === true || b.primary === true,
        state: str(b.current_state),
        createdAt: strOrNull(b.created_at),
        logicalSize: numOrNull(b.logical_size),
        dataTransferBytes: numOrNull(b.data_transfer_bytes),
        databases: databases[i],
      }),
    ),
  };
}

/** Size, version, connections and an exact row count + size for every table (one query each, tiny results). */
async function dbStats(): Promise<DbStats> {
  if (!db) throw new Error("Database not connected.");
  const [info, tables] = await Promise.all([
    db.execute(sql`
      select current_database() as name,
             pg_database_size(current_database())::bigint as bytes,
             current_setting('server_version') as version,
             (select count(*) from pg_stat_activity where datname = current_database())::int as connections`),
    db.execute(sql`
      select c.relname as name,
             pg_total_relation_size(c.oid)::bigint as bytes,
             (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint as rows
      from pg_class c join pg_namespace s on s.oid = c.relnamespace
      where s.nspname = 'public' and c.relkind = 'r'
      order by pg_total_relation_size(c.oid) desc`),
  ]);
  const i = info.rows[0] as Record<string, unknown>;
  return {
    name: str(i.name),
    bytes: num(i.bytes),
    version: str(i.version),
    connections: num(i.connections),
    tables: (tables.rows as Record<string, unknown>[]).map((t) => ({ name: str(t.name), rows: num(t.rows), bytes: num(t.bytes) })),
  };
}

export async function getNeonOverview(wanted?: string): Promise<NeonOverview> {
  const key = (await getSetting("neon.apiKey")).trim();
  const host = databaseHost();
  const out: NeonOverview = { configured: Boolean(key), endpoints: [], branches: [], projects: [], selectedIsOurs: true, dbHost: host, now: Date.now() };
  const [api, stats] = await Promise.allSettled([key && host ? apiOverview(key, host, wanted) : Promise.resolve(null), dbStats()]);
  if (api.status === "fulfilled" && api.value) Object.assign(out, api.value);
  else if (api.status === "rejected") out.apiError = (api.reason as Error).message;
  if (stats.status === "fulfilled") out.db = stats.value;
  else out.dbError = (stats.reason as Error).message;
  return out;
}
