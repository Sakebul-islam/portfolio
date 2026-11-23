import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { clearSettingsMemo, getSetting } from "@/lib/settings";

/**
 * "My own network" exclusion for analytics. Whenever the admin is used, the network it was used from is
 * remembered, and page views from that network — any device on it (phone, laptop, another browser) — are
 * never counted. Only a salted hash of the network is stored (an IPv4 address, or an IPv6 /64 — one home's
 * whole block, so every device on the Wi-Fi matches), never the address itself.
 */

const KEY = "analytics.ownerNetworks";
const KEEP_MS = 90 * 86_400_000; // forgotten 90 days after the admin was last used from it
const REFRESH_MS = 86_400_000; // re-saved at most once a day per network
const MAX = 40;

type Entry = { h: string; until: number; at: number };

/** Salted hash of a normalised IP (see normalizeIp in lib/security). */
const hashNetwork = (ip: string) => createHash("sha256").update(`${process.env.ADMIN_SECRET ?? ""}:owner-net:${ip}`).digest("hex").slice(0, 32);

/**
 * This machine or a private network: local dev ("local" = no proxy header), loopback, LAN ranges and
 * IPv6 link-local / unique-local. Never real visitors.
 */
export function isLocalNetwork(ip: string): boolean {
  if (ip === "local") return true;
  const v4 = ip.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || a === 0;
  }
  if (ip.endsWith("::/64")) {
    const first = ip.split(":")[0];
    return ip === "0:0:0:0::/64" || /^f[cd]/.test(first) || /^fe[89ab]/.test(first); // ::1, fc00::/7, fe80::/10
  }
  return false;
}

function parse(raw: string): Entry[] {
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list)
      ? list.filter((e): e is Entry => typeof e?.h === "string" && typeof e?.until === "number" && typeof e?.at === "number")
      : [];
  } catch {
    return [];
  }
}

/** Straight from the table (not the 30 s memo), for read-modify-write. */
async function readFresh(): Promise<Entry[]> {
  if (!db) return [];
  const [row] = await db.select({ value: schema.settings.value }).from(schema.settings).where(eq(schema.settings.key, KEY)).limit(1);
  return row ? parse(row.value) : [];
}

async function write(list: Entry[]) {
  if (!db) return;
  const value = JSON.stringify(list);
  await db
    .insert(schema.settings)
    .values({ key: KEY, value, encrypted: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  clearSettingsMemo();
}

/** True when views from this (normalised) IP must not be counted. Uses the 30 s settings memo — cheap per beacon. */
export async function isOwnerNetwork(ip: string): Promise<boolean> {
  if (!ip || ip === "unknown") return false;
  const h = hashNetwork(ip);
  const now = Date.now();
  return parse(await getSetting(KEY)).some((e) => e.h === h && e.until > now);
}

/** Remember the network the admin is being used from (no-op for local / unknown IPs, and at most once a day). */
export async function markOwnerNetwork(ip: string): Promise<boolean> {
  if (!db || !ip || ip === "unknown" || isLocalNetwork(ip)) return false;
  const h = hashNetwork(ip);
  const now = Date.now();
  const list = (await readFresh()).filter((e) => e.until > now);
  const found = list.find((e) => e.h === h);
  if (found && found.at > now - REFRESH_MS) return false;
  const next = [{ h, until: now + KEEP_MS, at: now }, ...list.filter((e) => e.h !== h)].slice(0, MAX);
  await write(next);
  return true;
}

/** For Admin → Analytics: is the current network excluded, and how many networks are. */
export async function ownerNetworkStatus(ip: string) {
  const now = Date.now();
  const list = (await readFresh()).filter((e) => e.until > now);
  const local = isLocalNetwork(ip);
  return { thisNetwork: local || (ip !== "unknown" && list.some((e) => e.h === hashNetwork(ip))), local, count: list.length };
}

/** Forget every remembered network (they're re-added the next time the admin is used from them). */
export async function forgetOwnerNetworks() {
  await write([]);
}
