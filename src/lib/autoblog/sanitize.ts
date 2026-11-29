/**
 * Cleans an AI-written article before it's saved. The article is written from third-party pages, which
 * could try to slip links, tracking images or "install" commands into a post published under the owner's
 * name. So:
 *  - images are removed (the pipeline adds its own, copied to Cloudinary and credited);
 *  - links are kept only when they point to one of the article's sources or to well-known official
 *    documentation; any other link keeps its text but loses the link;
 *  - other bare URLs are shown as code, so they can't be clicked (GFM would otherwise auto-link them);
 *  - fenced code blocks are left exactly as written.
 */

import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { toString } from "mdast-util-to-string";
import { gfm } from "micromark-extension-gfm";
import { visit } from "unist-util-visit";

/** Official docs / project sites an article may link to besides its own sources. */
const TRUSTED_HOSTS = [
  "developer.mozilla.org", "web.dev", "developer.chrome.com", "chromestatus.com", "webkit.org", "w3.org", "whatwg.org",
  "nextjs.org", "react.dev", "vercel.com", "nodejs.org", "typescriptlang.org", "github.com", "npmjs.com", "vite.dev",
  "tailwindcss.com", "deno.com", "bun.sh", "svelte.dev", "vuejs.org", "angular.dev", "astro.build", "caniuse.com",
  "tc39.es", "ecma-international.org",
];
/**
 * Hosts where anyone can publish (a blanket allow would let a planted page through): links there are kept
 * only inside the same repository / path as one of the article's own sources.
 */
const OPEN_HOSTS = new Set(["github.com", "gist.github.com", "web.archive.org"]);

const hostOf = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

/** "github.com/owner/repo" prefixes taken from source URLs on open hosts (stored in the host set). */
const prefixOf = (url: string) => {
  const h = hostOf(url);
  if (!h || !OPEN_HOSTS.has(h)) return null;
  const path = new URL(url).pathname.split("/").filter(Boolean).slice(0, 2).join("/").toLowerCase();
  return path ? `${h}/${path}` : null;
};

/** Rough registrable domain: "blog.vercel.com" → "vercel.com", "news.bbc.co.uk" → "bbc.co.uk". */
export function siteOf(url: string) {
  const h = hostOf(url);
  if (!h) return null;
  const parts = h.split(".");
  const n = parts.length >= 3 && /^(co|com|org|net|ac|gov|edu)$/.test(parts[parts.length - 2]) ? 3 : 2;
  return parts.slice(-n).join(".");
}

/**
 * Whether an "official announcement" page found through links inside third-party articles can be trusted
 * as a link target: it must be on a well-known official host, or on the same site as one of the feed's own
 * articles. Otherwise a planted link could get an attacker's domain onto the allow-list.
 */
export function trustedOfficial(url: string, feedUrls: string[]) {
  const h = hostOf(url);
  if (!h || OPEN_HOSTS.has(h)) return false;
  if (TRUSTED_HOSTS.some((t) => h === t || h.endsWith(`.${t}`))) return true;
  const site = siteOf(url);
  return Boolean(site) && feedUrls.some((u) => siteOf(u) === site);
}

export function allowedLinkHosts(sourceUrls: string[]) {
  const hosts = new Set(TRUSTED_HOSTS);
  for (const u of sourceUrls) {
    const h = hostOf(u);
    if (!h) continue;
    if (OPEN_HOSTS.has(h)) {
      const prefix = prefixOf(u);
      if (prefix) hosts.add(prefix);
    } else hosts.add(h);
  }
  return hosts;
}

function allowed(url: string, hosts: Set<string>) {
  const h = hostOf(url.trim());
  if (!h) return false;
  if (OPEN_HOSTS.has(h)) {
    const full = `${h}${new URL(url.trim()).pathname.toLowerCase()}`;
    for (const a of hosts) if (a.includes("/") && (full === a || full.startsWith(`${a}/`))) return true;
    return false;
  }
  for (const a of hosts) if (!a.includes("/") && (h === a || h.endsWith(`.${a}`))) return true;
  return false;
}

/**
 * Final pass on the real Markdown tree, parsed exactly like the site renders it (GFM): every link, link
 * definition, autolink and image the renderer would produce is checked, so odd fences, nested brackets or
 * <…> destinations that slip past the text rules can't publish a link.
 */
function astPass(markdown: string, hosts: Set<string>, report: SanitizeReport): string {
  let md = markdown;
  for (let round = 0; round < 3; round++) {
    const tree = fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
    const edits: { start: number; end: number; text: string }[] = [];
    visit(tree, (node) => {
      const pos = node.position;
      if (!pos || pos.start.offset == null || pos.end.offset == null) return;
      if (node.type === "image" || node.type === "imageReference") {
        edits.push({ start: pos.start.offset, end: pos.end.offset, text: "" });
        report.removedImages++;
        return "skip";
      }
      if (node.type === "definition" && !allowed(node.url, hosts)) {
        edits.push({ start: pos.start.offset, end: pos.end.offset, text: "" });
        report.unlinked++;
        return "skip";
      }
      if (node.type === "link" && !allowed(node.url, hosts)) {
        // Keep the words, drop the link (brackets / angle brackets escaped so they can't re-form one).
        edits.push({ start: pos.start.offset, end: pos.end.offset, text: toString(node).replace(/[[\]<>]/g, "\\$&") });
        report.unlinked++;
        return "skip";
      }
    });
    if (!edits.length) break;
    edits.sort((a, b) => b.start - a.start);
    let last = Infinity;
    for (const e of edits) {
      if (e.end > last) continue; // inside an edit already applied
      md = md.slice(0, e.start) + e.text + md.slice(e.end);
      last = e.start;
    }
  }
  return md;
}

export type SanitizeReport = { removedImages: number; unlinked: number };

export function sanitizeArticle(markdown: string, hosts: Set<string>): { content: string; report: SanitizeReport } {
  const report: SanitizeReport = { removedImages: 0, unlinked: 0 };
  // Split out fenced code blocks (``` or ~~~) and leave them untouched.
  const parts = markdown.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m);
  const clean = parts.map((part, i) => {
    if (i % 2 === 1) return part; // code block
    let s = part;
    // Images: ![alt](url "title") and reference images ![alt][id]
    s = s.replace(/!\[[^\]\n]{0,300}\]\([^)\n]{0,2000}\)/g, () => (report.removedImages++, ""));
    s = s.replace(/!\[[^\]\n]{0,300}\]\[[^\]\n]{0,100}\]/g, () => (report.removedImages++, ""));
    // Reference definitions: [id]: url
    s = s.replace(/^[ \t]{0,3}\[[^\]\n]{1,100}\]:[ \t]*<?(\S{1,2000}?)>?(?:[ \t]+["'(].*)?$/gm, (m, url: string) =>
      allowed(url, hosts) ? m : (report.unlinked++, ""),
    );
    // Inline links: [text](url "title")
    s = s.replace(/\[([^\]\n]{1,300})\]\(\s*<?([^)\s>]{1,2000})>?(?:\s+["'][^"'\n]*["'])?\s*\)/g, (m, text: string, url: string) =>
      allowed(url, hosts) ? m : (report.unlinked++, text),
    );
    // Autolinks <https://…> and bare URLs (GFM turns these into links).
    s = s.replace(/<(https?:\/\/[^>\s]{1,2000})>/g, (m, url: string) => (allowed(url, hosts) ? m : (report.unlinked++, `\`${url}\``)));
    s = s.replace(/(^|[\s(])((?:https?:\/\/|www\.)[^\s<>()\]`]{1,2000})/g, (m, pre: string, url: string) => {
      const full = url.startsWith("www.") ? `https://${url}` : url;
      return allowed(full, hosts) ? m : (report.unlinked++, `${pre}\`${url}\``);
    });
    return s;
  });
  const content = astPass(clean.join(""), hosts, report);
  return { content: content.replace(/\n{3,}/g, "\n\n").trim(), report };
}
