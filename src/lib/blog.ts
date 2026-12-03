/** Blog list settings and URL helpers, shared by the server (queries) and the browser (links). No server imports. */

/** Cards per page in the /blog grid. Page 1 of the unfiltered list also shows the newest post as a featured card. */
export const BLOG_PAGE_SIZE = 9;
/** Longest accepted search text / tag name (anything longer is cut, never sent to the database as-is). */
export const BLOG_QUERY_MAX = 80;
/** Highest page number accepted in the URL (anything above is a 404 without touching the database). */
export const BLOG_MAX_PAGE = 999;

/** `/blog?tag=…&q=…&page=…#articles` with empty parts left out, so every list state has one clean URL. */
export function blogHref({ tag, q, page }: { tag?: string | null; q?: string; page?: number }, hash = true) {
  const sp = new URLSearchParams();
  if (tag) sp.set("tag", tag);
  if (q) sp.set("q", q);
  if (page && page > 1) sp.set("page", String(page));
  const qs = sp.toString();
  return `/blog${qs ? `?${qs}` : ""}${hash && (qs || page) ? "#articles" : ""}`;
}

/** Page numbers to show: always first and last, the current one and its neighbours, `null` for a gap ("…"). */
export function pageList(page: number, pages: number): (number | null)[] {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  for (const n of sorted) {
    const prev = out.at(-1);
    if (typeof prev === "number" && n - prev === 2) out.push(n - 1); // fill a single-number gap instead of "…"
    else if (typeof prev === "number" && n - prev > 2) out.push(null);
    out.push(n);
  }
  return out;
}
