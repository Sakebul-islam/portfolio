import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Sites that block automated reading (or require login) — suggest pasting into Quick add instead. */
export const BLOCKED_HOSTS: Record<string, string> = {
  "linkedin.com": "LinkedIn",
  "facebook.com": "Facebook",
  "fb.com": "Facebook",
  "instagram.com": "Instagram",
  "x.com": "X",
  "twitter.com": "X",
  "threads.net": "Threads",
  "tiktok.com": "TikTok",
};

export function blockedSite(host: string) {
  const h = host.toLowerCase().replace(/^www\./, "");
  const hit = Object.keys(BLOCKED_HOSTS).find((d) => h === d || h.endsWith(`.${d}`));
  return hit ? BLOCKED_HOSTS[hit] : null;
}

/** True for loopback, private, link-local, CGNAT and other non-public addresses (SSRF guard). */
function privateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    const mapped = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? privateIp(mapped[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
  );
}

export class SourceError extends Error {}

/**
 * Fetches a PUBLIC https URL (SSRF-safe: every redirect hop is re-checked) and returns the raw text.
 * Used for RSS/Atom feeds by the auto-blog.
 */
export async function fetchPublicRaw(raw: string, { accept = "*/*", maxBytes = 3_000_000, timeoutMs = 12_000 } = {}) {
  const { res, url } = await safeFetch(raw, accept, timeoutMs);
  if (!res.ok) throw new SourceError(`HTTP ${res.status}`);
  return { url, type: res.headers.get("content-type") ?? "", text: await readCapped(res, maxBytes) };
}

async function readCapped(res: Response, maxBytes: number) {
  const reader = res.body?.getReader();
  let out = "";
  if (!reader) return out;
  const dec = new TextDecoder();
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    out += dec.decode(value, { stream: true });
    if (size > maxBytes) {
      await reader.cancel();
      break;
    }
  }
  return out;
}

async function safeFetch(raw: string, accept: string, timeoutMs: number) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SourceError("That doesn't look like a valid link.");
  }
  if (url.username || url.password) throw new SourceError("Links with credentials aren't allowed.");
  let res: Response | null = null;
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "https:") throw new SourceError("Only https:// links are supported.");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
    if (!addrs.length) throw new SourceError("Couldn't find that website.");
    if (addrs.some((a) => privateIp(a.address))) throw new SourceError("That address isn't a public website.");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      res = await fetch(url, {
        signal: ctrl.signal,
        redirect: "manual",
        cache: "no-store",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; sakebul.com auto-blog)", Accept: accept },
      });
    } catch {
      throw new SourceError("The site didn't respond in time.");
    } finally {
      clearTimeout(timer);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    break;
  }
  if (!res || (res.status >= 300 && res.status < 400)) throw new SourceError("Too many redirects.");
  return { res, url: url.toString() };
}

/** Fetches a PUBLIC https page and returns its readable text (title, description, body). */
export async function fetchPublicText(raw: string) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SourceError("That doesn't look like a valid link.");
  }
  if (url.protocol !== "https:") throw new SourceError("Only https:// links are supported.");
  if (url.username || url.password) throw new SourceError("Links with credentials aren't allowed.");
  const blocked = blockedSite(url.hostname);
  if (blocked) throw new SourceError(`${blocked} blocks automated reading — copy your ${blocked} About section into “Quick add” instead.`);

  // Follow redirects manually so every hop is re-checked (no bouncing to internal addresses).
  let res: Response | null = null;
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "https:") throw new SourceError("Only https:// links are supported.");
    const blockedHop = blockedSite(url.hostname);
    if (blockedHop) throw new SourceError(`That link leads to ${blockedHop}, which blocks automated reading.`);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
    if (!addrs.length) throw new SourceError("Couldn't find that website.");
    if (addrs.some((a) => privateIp(a.address))) throw new SourceError("That address isn't a public website.");

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    try {
      res = await fetch(url, {
        signal: ctrl.signal,
        redirect: "manual",
        cache: "no-store",
        headers: { "User-Agent": "Mozilla/5.0 (portfolio knowledge importer)", Accept: "text/html,text/plain,application/xhtml+xml" },
      });
    } catch {
      throw new SourceError("The site didn't respond in time.");
    } finally {
      clearTimeout(timer);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    break;
  }
  if (!res) throw new SourceError("Couldn't read that page.");
  if (res.status >= 300 && res.status < 400) throw new SourceError("Too many redirects.");
  if (!res.ok) throw new SourceError(`The site returned HTTP ${res.status}.`);
  const finalUrl = url.toString();
  const type = res.headers.get("content-type") ?? "";
  if (!/text\/html|text\/plain|xhtml/.test(type)) throw new SourceError("That link isn't a web page.");

  // Read at most ~2 MB.
  const reader = res.body?.getReader();
  let html = "";
  if (reader) {
    const dec = new TextDecoder();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      html += dec.decode(value, { stream: true });
      if (size > 2_000_000) {
        await reader.cancel();
        break;
      }
    }
  }

  const pick = (re: RegExp) => html.match(re)?.[1]?.trim() ?? "";
  const decode = (s: string) =>
    s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
  const title = decode(pick(/<title[^>]*>([\s\S]*?)<\/title>/i));
  const description = decode(
    pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i),
  );
  const body = decode(
    html
      .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 20_000);

  if (body.length < 120 && !description)
    throw new SourceError("The page has almost no readable text (it may load content with JavaScript). Paste the details into Quick add instead.");
  return { url: finalUrl, title: title.slice(0, 200), description: description.slice(0, 500), body };
}
