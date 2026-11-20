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

/** Official docs / project sites an article may link to besides its own sources. */
const TRUSTED_HOSTS = [
  "developer.mozilla.org", "web.dev", "developer.chrome.com", "chromestatus.com", "webkit.org", "w3.org", "whatwg.org",
  "nextjs.org", "react.dev", "vercel.com", "nodejs.org", "typescriptlang.org", "github.com", "npmjs.com", "vite.dev",
  "tailwindcss.com", "deno.com", "bun.sh", "svelte.dev", "vuejs.org", "angular.dev", "astro.build", "caniuse.com",
  "tc39.es", "ecma-international.org", "web.archive.org",
];

const hostOf = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

export function allowedLinkHosts(sourceUrls: string[]) {
  return new Set([...TRUSTED_HOSTS, ...(sourceUrls.map(hostOf).filter(Boolean) as string[])]);
}

function allowed(url: string, hosts: Set<string>) {
  const h = hostOf(url.trim());
  if (!h) return false;
  for (const a of hosts) if (h === a || h.endsWith(`.${a}`)) return true;
  return false;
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
  return { content: clean.join("").replace(/\n{3,}/g, "\n\n").trim(), report };
}
