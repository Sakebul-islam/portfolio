import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { db, schema } from "@/db";
import { clearSettingsMemo, encrypt, getSetting, getSettingStrict } from "./settings";

/**
 * Passkeys for the admin (WebAuthn): sign in with the device's fingerprint, face or PIN — Windows Hello on
 * the desktop, Touch ID / Face ID on a Mac or iPhone, the fingerprint on Android, or a phone held up to the
 * desktop's QR code. Every sign-in REQUIRES user verification (the biometric/PIN step), so a passkey is a
 * complete two-factor sign-in on its own (the device + you).
 *
 * Stored in settings as auth.passkeys (encrypted JSON) — auth.* keys are never restored from a backup file.
 * The challenge for each ceremony lives in a signed, 5-minute, httpOnly cookie (nothing written to the DB).
 */

const PASSKEYS_KEY = "auth.passkeys";
const CHALLENGE_COOKIE = "admin_pk";
const CHALLENGE_SEC = 5 * 60;
const RP_NAME = "sakebul.com admin";
const MAX_PASSKEYS = 10;

export type StoredPasskey = {
  id: string; // credential ID (base64url)
  publicKey: string; // base64url
  counter: number;
  transports?: string[];
  name: string;
  deviceType?: string; // "singleDevice" | "multiDevice" (synced, e.g. Google Password Manager / iCloud Keychain)
  backedUp?: boolean;
  createdAt: string;
  lastUsedAt?: string | null;
};
export type PasskeyView = Omit<StoredPasskey, "publicKey" | "counter" | "transports">;

const secret = () => process.env.ADMIN_SECRET ?? "";
const sign = (v: string) => createHmac("sha256", secret()).update(`pk:${v}`).digest("base64url");
const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/* ───────── where we are: origin + RP ID ───────── */

/**
 * The page's origin, accepted only if it is the live site (Settings → SEO site URL) or, in development,
 * localhost. The RP ID is its host name — passkeys made on sakebul.com work only on sakebul.com.
 */
async function relyingParty(): Promise<{ origin: string; rpID: string }> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  const origin = h.get("origin") ?? `${proto}://${host}`;
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(await getSetting("seo.siteUrl")).origin);
  } catch {
    /* no site URL */
  }
  if (process.env.URL) allowed.add(new URL(process.env.URL).origin); // Netlify's primary URL
  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://localhost:3000");
    allowed.add(`http://${host}`);
  }
  if (!allowed.has(origin)) throw new Error("Passkeys only work on the site's own address.");
  return { origin, rpID: new URL(origin).hostname };
}

/* ───────── storage ───────── */

async function readPasskeys(): Promise<StoredPasskey[]> {
  const r = await getSettingStrict(PASSKEYS_KEY);
  if (!r.ok) throw new Error("Passkeys can't be read right now — try again in a minute.");
  try {
    return r.value ? (JSON.parse(r.value) as StoredPasskey[]) : [];
  } catch {
    return [];
  }
}

async function writePasskeys(list: StoredPasskey[]) {
  if (!db) throw new Error("Database not connected.");
  const v = list.length ? encrypt(JSON.stringify(list)) : "";
  await db
    .insert(schema.settings)
    .values({ key: PASSKEYS_KEY, value: v, encrypted: list.length > 0, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: v, encrypted: list.length > 0, updatedAt: new Date() } });
  clearSettingsMemo();
}

export async function listPasskeys(): Promise<PasskeyView[]> {
  return (await readPasskeys()).map(({ id, name, deviceType, backedUp, createdAt, lastUsedAt }) => ({ id, name, deviceType, backedUp, createdAt, lastUsedAt }));
}

/** True when at least one passkey exists (so the login page can offer it). Never throws. */
export async function hasPasskeys() {
  try {
    return (await readPasskeys()).length > 0;
  } catch {
    return false;
  }
}

/* ───────── challenge cookie ───────── */

async function saveChallenge(kind: "reg" | "auth", challenge: string) {
  const payload = `${kind}.${challenge}.${Date.now() + CHALLENGE_SEC * 1000}`;
  (await cookies()).set(CHALLENGE_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/", // the sign-in form may live at a secret address outside /admin
    maxAge: CHALLENGE_SEC,
  });
}

/** Reads and clears the challenge (each one is single-use). */
async function takeChallenge(kind: "reg" | "auth"): Promise<string | null> {
  const jar = await cookies();
  const raw = jar.get(CHALLENGE_COOKIE)?.value ?? "";
  jar.set(CHALLENGE_COOKIE, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "strict" });
  const i = raw.lastIndexOf(".");
  if (i < 0 || raw.length > 400) return null;
  const payload = raw.slice(0, i);
  if (!safeEqual(raw.slice(i + 1), sign(payload))) return null;
  const [k, challenge, expires] = payload.split(".");
  if (k !== kind || !challenge || !(Number(expires) > Date.now())) return null;
  return challenge;
}

/* ───────── registration (signed in, Admin → Security) ───────── */

/** A fixed, opaque user handle for the single admin (so a device keeps one passkey for this site). */
const userHandle = () => createHash("sha256").update(`admin-user:${secret()}`).digest().subarray(0, 16);

export async function registrationOptions(email: string) {
  if (secret().length < 32) throw new Error("ADMIN_SECRET isn't set.");
  const { rpID } = await relyingParty();
  const existing = await readPasskeys();
  if (existing.length >= MAX_PASSKEYS) throw new Error(`You already have ${MAX_PASSKEYS} passkeys — remove one first.`);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: email || "admin",
    userDisplayName: "sakebul.com admin",
    userID: new Uint8Array(userHandle()),
    attestationType: "none",
    excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    timeout: 120_000,
  });
  await saveChallenge("reg", options.challenge);
  return options;
}

export async function registerPasskey(response: RegistrationResponseJSON, name: string): Promise<PasskeyView> {
  const challenge = await takeChallenge("reg");
  if (!challenge) throw new Error("The passkey request expired — try again.");
  const { origin, rpID } = await relyingParty();
  const v = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  if (!v.verified || !v.registrationInfo) throw new Error("The passkey couldn't be verified.");
  const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
  const list = await readPasskeys();
  if (list.some((p) => p.id === credential.id)) throw new Error("This passkey is already saved.");
  const stored: StoredPasskey = {
    id: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString("base64url"),
    counter: credential.counter,
    transports: credential.transports,
    name: name.trim().slice(0, 40) || "Passkey",
    deviceType: credentialDeviceType,
    backedUp: credentialBackedUp,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  };
  await writePasskeys([...list, stored]);
  return { id: stored.id, name: stored.name, deviceType: stored.deviceType, backedUp: stored.backedUp, createdAt: stored.createdAt, lastUsedAt: null };
}

export async function removePasskey(id: string) {
  const list = await readPasskeys();
  const next = list.filter((p) => p.id !== id);
  if (next.length === list.length) throw new Error("That passkey doesn't exist.");
  await writePasskeys(next);
}

export async function renamePasskey(id: string, name: string) {
  const list = await readPasskeys();
  const p = list.find((x) => x.id === id);
  if (!p) throw new Error("That passkey doesn't exist.");
  p.name = name.trim().slice(0, 40) || p.name;
  await writePasskeys(list);
}

/* ───────── sign-in ───────── */

export async function authenticationOptions() {
  if (secret().length < 32) throw new Error("ADMIN_SECRET isn't set.");
  const { rpID } = await relyingParty();
  // Discoverable credentials: no allow-list, so the browser shows the passkeys it holds for this site
  // (including ones on a nearby phone via the QR code).
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required", timeout: 120_000 });
  await saveChallenge("auth", options.challenge);
  return options;
}

/** Verifies a passkey sign-in (with its biometric/PIN check). Returns the passkey's name, or throws. */
export async function verifyPasskeySignIn(response: AuthenticationResponseJSON): Promise<string> {
  const challenge = await takeChallenge("auth");
  if (!challenge) throw new Error("The sign-in request expired — try again.");
  const list = await readPasskeys();
  const p = list.find((x) => x.id === response.id);
  if (!p) throw new Error("This passkey isn't registered for this admin.");
  const { origin, rpID } = await relyingParty();
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true, // the fingerprint / face / PIN step must have happened
    credential: { id: p.id, publicKey: new Uint8Array(Buffer.from(p.publicKey, "base64url")), counter: p.counter, transports: p.transports },
  });
  if (!v.verified) throw new Error("The passkey couldn't be verified.");
  p.counter = v.authenticationInfo.newCounter;
  p.lastUsedAt = new Date().toISOString();
  await writePasskeys(list);
  return p.name;
}
