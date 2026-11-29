import "server-only";
import { lookup } from "node:dns/promises";
import dns from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent, fetch as pinnedFetch } from "undici";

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

/** Every non-public range (RFC 6890 special-purpose + private/loopback/link-local/multicast/test nets). */
const NON_PUBLIC = (() => {
  const b = new BlockList();
  const v4: [string, number][] = [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
    ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
    ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
  ];
  const v6: [string, number][] = [
    ["::", 96], // ::, ::1 and IPv4-compatible ::a.b.c.d
    ["64:ff9b::", 96], ["64:ff9b:1::", 48], // NAT64 (could reach internal IPv4)
    ["100::", 64], ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], // discard, IETF/Teredo, docs, 6to4
    ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8], // unique-local, link-local, site-local, multicast
  ];
  for (const [a, p] of v4) b.addSubnet(a, p, "ipv4");
  for (const [a, p] of v6) b.addSubnet(a, p, "ipv6");
  return b;
})();

/** "::ffff:7f00:1" / "::ffff:127.0.0.1" → "127.0.0.1"; anything else → null. */
function mappedIpv4(ip: string): string | null {
  const v = ip.toLowerCase();
  const dotted = v.match(/^(?:0{0,4}:){0,5}:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) return dotted[1];
  const hex = v.match(/^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!hex) return null;
  const hi = parseInt(hex[1], 16);
  const lo = parseInt(hex[2], 16);
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

/** True for loopback, private, link-local, CGNAT, NAT64/6to4 and every other non-public address (SSRF guard). */
function privateIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 6) {
    const v4 = mappedIpv4(ip);
    if (v4) return privateIp(v4);
    return NON_PUBLIC.check(ip, "ipv6");
  }
  if (kind === 4) return NON_PUBLIC.check(ip, "ipv4");
  return true; // not an IP at all → never connect
}

/** Only standard HTTPS — no probing other ports. */
function checkUrl(url: URL) {
  if (url.protocol !== "https:") throw new SourceError("Only https:// links are supported.");
  if (url.username || url.password) throw new SourceError("Links with credentials aren't allowed.");
  if (url.port && url.port !== "443") throw new SourceError("Only standard https links (port 443) are supported.");
}

/** Resolves the host and refuses non-public addresses. */
async function assertPublicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new SourceError("Couldn't find that website.");
  if (addrs.some((a) => privateIp(a.address))) throw new SourceError("That address isn't a public website.");
}

/**
 * DNS-rebinding guard: the address checked above and the address actually connected to could differ if the
 * DNS answer changes in between. This agent re-checks the IP at connect time (the lookup the socket really
 * uses), so a host that first answers with a public IP and then with 127.0.0.1 / 169.254.169.254 is refused.
 */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, verbatim: true }, (err, address, family) => {
    if (err) return callback(err, address as string, family as number);
    const list = Array.isArray(address) ? address : [{ address, family }];
    if (!list.length || list.some((a) => privateIp(a.address))) {
      return callback(new SourceError("That address isn't a public website."), "", 4);
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dns.lookup's overloads (all / single)
    (callback as any)(null, address, family);
  });
};
const PUBLIC_ONLY = new Agent({ connect: { lookup: guardedLookup } });

/** Reads a response body as text, at most `maxBytes`; the request's deadline (signal) also covers this. */
async function readBody(res: Response, maxBytes: number) {
  const reader = res.body?.getReader();
  let out = "";
  if (!reader) return out;
  const dec = new TextDecoder();
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      out += dec.decode(value, { stream: true });
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } catch {
    throw new SourceError("The site didn't respond in time.");
  }
  return out;
}

export class SourceError extends Error {}

/**
 * Fetches a PUBLIC https URL (SSRF-safe: every redirect hop is re-checked) and returns the raw text.
 * Used for RSS/Atom feeds by the auto-blog.
 */
export async function fetchPublicRaw(raw: string, { accept = "*/*", maxBytes = 3_000_000, timeoutMs = 12_000 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs); // one deadline for connecting, redirects AND reading the body
  const { res, url } = await safeFetch(raw, accept, signal, "Mozilla/5.0 (compatible; sakebul.com auto-blog)");
  if (!res.ok) throw new SourceError(`HTTP ${res.status}`);
  return { url, type: res.headers.get("content-type") ?? "", text: await readBody(res, maxBytes) };
}

/** Follows redirects manually so every hop is re-checked (no bouncing to internal addresses or other ports). */
async function safeFetch(raw: string, accept: string, signal: AbortSignal, userAgent: string, onHop?: (url: URL) => void) {
  let url: URL;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw new SourceError("That doesn't look like a valid link.");
  }
  let res: Response | null = null;
  for (let hop = 0; hop < 5; hop++) {
    checkUrl(url);
    onHop?.(url);
    await assertPublicHost(url);
    try {
      res = (await pinnedFetch(url, {
        signal,
        redirect: "manual",
        dispatcher: PUBLIC_ONLY,
        headers: { "User-Agent": userAgent, Accept: accept },
      })) as unknown as Response;
    } catch (err) {
      const cause = (err as { cause?: unknown }).cause;
      if (cause instanceof SourceError) throw cause; // blocked by the public-address guard
      throw new SourceError("The site didn't respond in time.");
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => {});
      try {
        url = new URL(location, url);
      } catch {
        throw new SourceError("The site redirected to an invalid link.");
      }
      continue;
    }
    break;
  }
  if (!res || (res.status >= 300 && res.status < 400)) throw new SourceError("Too many redirects.");
  return { res, url: url.toString() };
}

const NOISE_TAGS = new Set(["script", "style", "noscript", "svg", "template", "iframe"]);

/**
 * Removes comments and script/style/svg/… blocks in ONE linear pass (indexOf-based). Regexes like
 * /<script[\s\S]*?<\/script>/ take minutes on crafted pages full of unclosed tags.
 */
function stripNoise(html: string) {
  const lower = html.toLowerCase();
  let out = "";
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, lt);
    if (lower.startsWith("<!--", lt)) {
      const end = lower.indexOf("-->", lt + 4);
      out += " ";
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    const name = /^<([a-z][a-z0-9]{0,15})/.exec(lower.slice(lt, lt + 18))?.[1];
    if (name && NOISE_TAGS.has(name)) {
      const close = lower.indexOf(`</${name}`, lt + 1);
      const gt = close < 0 ? -1 : lower.indexOf(">", close);
      out += " ";
      i = gt < 0 ? html.length : gt + 1;
      continue;
    }
    out += "<";
    i = lt + 1;
  }
  return out;
}

/**
 * Fetches a PUBLIC https page and returns its readable text (title, description, body), lead image and links.
 * `allowEmpty`: don't reject pages that render their text with JavaScript (their title / image are still useful).
 */
export async function fetchPublicText(raw: string, { allowEmpty = false } = {}) {
  const first = (() => {
    try {
      return new URL(String(raw).trim());
    } catch {
      throw new SourceError("That doesn't look like a valid link.");
    }
  })();
  checkUrl(first);
  const blocked = blockedSite(first.hostname);
  if (blocked) throw new SourceError(`${blocked} blocks automated reading — copy your ${blocked} About section into “Quick add” instead.`);

  const signal = AbortSignal.timeout(15_000); // one deadline for connecting, redirects AND reading the page
  const { res, url: finalUrl } = await safeFetch(first.href, "text/html,text/plain,application/xhtml+xml", signal, "Mozilla/5.0 (portfolio knowledge importer)", (u) => {
    const hop = blockedSite(u.hostname);
    if (hop) throw new SourceError(`That link leads to ${hop}, which blocks automated reading.`);
  });
  if (!res.ok) throw new SourceError(`The site returned HTTP ${res.status}.`);
  const type = res.headers.get("content-type") ?? "";
  if (!/text\/html|text\/plain|xhtml/.test(type)) throw new SourceError("That link isn't a web page.");

  const html = await readBody(res, 2_000_000); // at most ~2 MB
  const head = html.slice(0, 200_000); // title / meta live near the top — never scan megabytes with these regexes

  const pick = (re: RegExp) => head.match(re)?.[1]?.trim() ?? "";
  const decode = (s: string) =>
    s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
  const title = decode(pick(/<title[^>]*>([^<]*)<\/title>/i) || pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i));
  const description = decode(
    pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i),
  );
  const body = decode(
    stripNoise(html)
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^<>]*>/gi, "\n")
      .replace(/<[^<>]*>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 20_000);

  if (body.length < 120 && !description && !allowEmpty)
    throw new SourceError("The page has almost no readable text (it may load content with JavaScript). Paste the details into Quick add instead.");
  // The article's lead image, as it shares it on social media (og:image / twitter:image) — https only.
  const meta = (name: string) =>
    pick(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)["']`, "i")) ||
    pick(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${name}["']`, "i"));
  const rawImage = decode(meta("og:image:secure_url") || meta("og:image") || meta("twitter:image") || meta("twitter:image:src"));
  let image = "";
  try {
    const u = rawImage ? new URL(rawImage, finalUrl) : null;
    if (u?.protocol === "https:") image = u.href.slice(0, 1000);
  } catch {
    /* no usable image */
  }
  // Links on the page (https only, resolved, deduped) — lets the auto-blog find a story's official announcement.
  const links: { url: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const m of stripNoise(html.slice(0, 800_000)).matchAll(/<a\s[^<>]{0,500}?href=["']([^"'<>\s]{1,1000})["'][^<>]{0,500}>([^]{0,400}?)<\/a>/gi)) {
    if (links.length >= 150) break;
    try {
      const u = new URL(decode(m[1]), finalUrl);
      if (u.protocol !== "https:") continue;
      u.hash = "";
      if (seen.has(u.href)) continue;
      seen.add(u.href);
      links.push({ url: u.href.slice(0, 1000), text: decode(m[2].replace(/<[^<>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 160) });
    } catch {
      /* not a usable link */
    }
  }
  return { url: finalUrl, title: title.slice(0, 200), description: description.slice(0, 500), body, image, links };
}
