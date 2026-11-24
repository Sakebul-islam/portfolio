import "server-only";
import { db, schema } from "@/db";
import { clearSettingsMemo, encrypt, getSetting } from "./settings";

/**
 * Posting to your own LinkedIn profile through LinkedIn's official API ("Share on LinkedIn" +
 * "Sign In with LinkedIn using OpenID Connect" products on your LinkedIn developer app).
 *
 *  - Admin → Settings → LinkedIn: the app's Client ID and Client Secret.
 *  - Admin → Auto-blog → "Connect LinkedIn": signs in once and stores the access token (encrypted).
 *    LinkedIn tokens last 60 days; the admin shows when it expires and how to reconnect.
 */

const TOKEN_KEY = "linkedin.token"; // encrypted JSON (not in the settings registry: never shown or edited as a field)
const SCOPES = "openid profile w_member_social";

type Token = { accessToken: string; expiresAt: string; personUrn: string; name: string; connectedAt: string };

export const linkedinRedirectUri = (siteUrl: string) => `${siteUrl.replace(/\/$/, "")}/admin/linkedin/callback`;

async function app() {
  const [clientId, clientSecret] = await Promise.all([getSetting("linkedin.clientId"), getSetting("linkedin.clientSecret")]);
  return { clientId: clientId.trim(), clientSecret: clientSecret.trim() };
}

async function readToken(): Promise<Token | null> {
  try {
    const raw = await getSetting(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as Token) : null;
  } catch {
    return null;
  }
}

async function writeToken(t: Token | null) {
  if (!db) throw new Error("Database not connected.");
  const value = t ? encrypt(JSON.stringify(t)) : "";
  await db
    .insert(schema.settings)
    .values({ key: TOKEN_KEY, value, encrypted: true, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, encrypted: true, updatedAt: new Date() } });
  clearSettingsMemo();
}

export type LinkedinStatus = {
  /** Client ID and Secret are saved in Settings → LinkedIn. */
  configured: boolean;
  connected: boolean;
  name?: string;
  expiresAt?: string;
  expired?: boolean;
  /** Whole days until the 60-day connection runs out. */
  daysLeft?: number;
  /** Where LinkedIn sends you back after signing in — must be listed in the app's Auth settings. */
  redirectUri: string;
};

export async function linkedinStatus(): Promise<LinkedinStatus> {
  const [{ clientId, clientSecret }, token, site] = await Promise.all([app(), readToken(), getSetting("seo.siteUrl")]);
  const siteUrl = site || "https://sakebul.com";
  const expired = token ? Date.parse(token.expiresAt) <= Date.now() : undefined;
  return {
    configured: Boolean(clientId && clientSecret),
    connected: Boolean(token?.accessToken),
    name: token?.name,
    expiresAt: token?.expiresAt,
    expired,
    daysLeft: token ? Math.max(0, Math.ceil((Date.parse(token.expiresAt) - Date.now()) / 86_400_000)) : undefined,
    redirectUri: linkedinRedirectUri(siteUrl),
  };
}

/** The LinkedIn sign-in page (step 1 of connecting). */
export async function linkedinAuthUrl(state: string) {
  const { clientId } = await app();
  if (!clientId) throw new Error("Add the LinkedIn app's Client ID and Client Secret in Settings → LinkedIn first.");
  const siteUrl = (await getSetting("seo.siteUrl")) || "https://sakebul.com";
  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: linkedinRedirectUri(siteUrl), state, scope: SCOPES });
  return `https://www.linkedin.com/oauth/v2/authorization?${q}`;
}

/** Step 2: trades LinkedIn's one-time code for an access token and remembers whose profile it is. */
export async function linkedinConnect(code: string) {
  const { clientId, clientSecret } = await app();
  const siteUrl = (await getSetting("seo.siteUrl")) || "https://sakebul.com";
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: linkedinRedirectUri(siteUrl), client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(15_000),
  });
  const tok = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !tok.access_token) throw new Error(tok.error_description || `LinkedIn sign-in failed (HTTP ${res.status}).`);

  const me = await fetch("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` }, signal: AbortSignal.timeout(15_000) });
  const info = (await me.json().catch(() => ({}))) as { sub?: string; name?: string };
  if (!me.ok || !info.sub) throw new Error(`Couldn't read your LinkedIn profile (HTTP ${me.status}) — is "Sign In with LinkedIn using OpenID Connect" added to the app?`);

  const t: Token = {
    accessToken: tok.access_token,
    expiresAt: new Date(Date.now() + (tok.expires_in ?? 5_184_000) * 1000).toISOString(),
    personUrn: `urn:li:person:${info.sub}`,
    name: info.name ?? "",
    connectedAt: new Date().toISOString(),
  };
  await writeToken(t);
  return t;
}

export async function linkedinDisconnect() {
  await writeToken(null);
}

/* ───────── posting ───────── */

/** LinkedIn's versioned REST API needs a "YYYYMM" version it still supports (about a year back). */
let workingVersion = "";
function versions() {
  const out: string[] = [];
  const d = new Date();
  for (let i = 1; i <= 12; i++) {
    const v = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(`${v.getUTCFullYear()}${String(v.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return workingVersion ? [workingVersion, ...out.filter((v) => v !== workingVersion)] : out;
}

async function rest(path: string, token: string, body: unknown) {
  let last = "";
  for (const v of versions()) {
    const res = await fetch(`https://api.linkedin.com/rest/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "LinkedIn-Version": v,
        "X-Restli-Protocol-Version": "2.0.0",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    // An unsupported API version → try the previous month.
    if (res.status === 426 || /NONEXISTENT_VERSION|VERSION_MISSING|not active/i.test(text)) {
      last = text.slice(0, 200);
      continue;
    }
    workingVersion = v;
    if (res.status === 401) throw new Error("LinkedIn says the connection expired — reconnect LinkedIn in Admin → Auto-blog.");
    if (!res.ok) throw new Error(`LinkedIn HTTP ${res.status}: ${text.slice(0, 300)}`);
    return { res, json: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
  }
  throw new Error(`LinkedIn didn't accept any API version (${last}).`);
}

/** Uploads an image (e.g. the post's cover) so it can be the link preview's thumbnail. */
async function uploadImage(token: string, owner: string, imageUrl: string) {
  const { json } = await rest("images?action=initializeUpload", token, { initializeUploadRequest: { owner } });
  const value = json.value as { uploadUrl?: string; image?: string } | undefined;
  if (!value?.uploadUrl || !value.image) throw new Error("LinkedIn didn't return an image upload address.");
  const img = await fetch(imageUrl, { signal: AbortSignal.timeout(20_000) });
  if (!img.ok) throw new Error(`Couldn't read the cover image (HTTP ${img.status}).`);
  const put = await fetch(value.uploadUrl, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": img.headers.get("content-type") ?? "image/jpeg" },
    body: Buffer.from(await img.arrayBuffer()),
    signal: AbortSignal.timeout(30_000),
  });
  if (!put.ok) throw new Error(`LinkedIn image upload failed (HTTP ${put.status}).`);
  return value.image;
}

/**
 * LinkedIn posts use "little text": these characters must be escaped or the post is rejected / mangled.
 * Hashtags are written with LinkedIn's hashtag template so they become real, clickable hashtags.
 */
const escapeLittleText = (s: string) => s.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`);
const hashtag = (tag: string) => `{hashtag|\\#|${tag.replace(/[^\p{L}\p{N}_]/gu, "")}}`;

export type LinkedinArticle = {
  /** The post text, plain (no markup). */
  text: string;
  hashtags: string[];
  url: string;
  title: string;
  description: string;
  imageUrl?: string | null;
};

/** Publishes a post with a link preview card on the connected profile. Returns the post's URN. */
export async function shareArticleOnLinkedin(a: LinkedinArticle) {
  const token = await readToken();
  if (!token?.accessToken) throw new Error("LinkedIn isn't connected — connect it in Admin → Auto-blog.");
  if (Date.parse(token.expiresAt) <= Date.now()) throw new Error("The LinkedIn connection expired (they last 60 days) — reconnect it in Admin → Auto-blog.");

  let thumbnail: string | undefined;
  if (a.imageUrl) {
    try {
      thumbnail = await uploadImage(token.accessToken, token.personUrn, a.imageUrl);
    } catch {
      thumbnail = undefined; // the post still goes out, LinkedIn just shows the card without our image
    }
  }
  const tags = [...new Set(a.hashtags.map((t) => t.replace(/^#/, "").trim()).filter(Boolean))];
  const commentary = `${escapeLittleText(a.text.trim())}${tags.length ? `\n\n${tags.map(hashtag).join(" ")}` : ""}`.slice(0, 3000);
  const { res } = await rest("posts", token.accessToken, {
    author: token.personUrn,
    commentary,
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    content: {
      article: {
        source: a.url,
        title: a.title.slice(0, 200),
        description: a.description.slice(0, 250),
        ...(thumbnail && { thumbnail }),
      },
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  });
  const urn = res.headers.get("x-restli-id") ?? res.headers.get("x-linkedin-id") ?? "";
  return { urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : "https://www.linkedin.com/in/me/recent-activity/all/" };
}
