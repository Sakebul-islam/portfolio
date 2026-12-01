import "server-only";
import { createSign } from "node:crypto";
import { getSetting } from "./settings";

/**
 * Google Search Console: resubmits the sitemap whenever new posts go live, so Google re-reads it right away
 * instead of on its own schedule. (Google has no "index this URL" API for normal pages — its Indexing API
 * is only allowed for job postings and livestreams — so a sitemap resubmit is the supported way.)
 *
 * Auth: a Google Cloud service account (Admin → Settings → SEO → "Google service account key"), with the
 * Search Console API enabled and the service account's email added as a Full user of the property.
 */
type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

async function accessToken(sa: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/webmasters", aud: tokenUri, iat: now, exp: now + 3600 }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(sa.private_key).toString("base64url");
  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${signature}` }),
    signal: AbortSignal.timeout(15_000),
  });
  const out = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string };
  if (!out.access_token) throw new Error(`Google sign-in failed: ${out.error_description || out.error || `HTTP ${res.status}`}`);
  return out.access_token;
}

/** Resubmits sitemap.xml to Search Console. Returns a short report (never throws for "not set up"). */
export async function submitSitemapToGoogle(): Promise<string> {
  const raw = await getSetting("seo.googleServiceAccount");
  if (!raw) return "google: not set up (no service account key)";
  const siteUrl = ((await getSetting("seo.siteUrl")) || "https://sakebul.com").replace(/\/+$/, "");
  if (process.env.NODE_ENV !== "production" || /localhost|\.local$/.test(new URL(siteUrl).hostname)) return "google: skipped (not the live site)";
  let sa: ServiceAccount;
  try {
    sa = JSON.parse(raw) as ServiceAccount;
  } catch {
    return "google: the saved service account key isn't valid JSON";
  }
  const token = await accessToken(sa);
  // URL-prefix property ("https://sakebul.com/"); a Domain property ("sc-domain:sakebul.com") is tried next.
  // The sitemap (every page) and the RSS feed (newest posts — Google reads RSS as a sitemap and checks it often).
  const maps = [`${siteUrl}/sitemap.xml`, `${siteUrl}/blog/feed.xml`].map(encodeURIComponent);
  for (const property of [`${siteUrl}/`, `sc-domain:${new URL(siteUrl).hostname}`]) {
    const put = (sitemap: string) =>
      fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps/${sitemap}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      });
    const res = await put(maps[0]);
    if (res.ok) {
      const feed = await put(maps[1]).catch(() => null);
      return `google: sitemap${feed?.ok ? " + feed" : ""} resubmitted (${property})`;
    }
    if (res.status !== 403 && res.status !== 404) return `google: HTTP ${res.status}`;
  }
  return "google: no access — add the service account's email as a Full user in Search Console → Settings → Users and permissions";
}
