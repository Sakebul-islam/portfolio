import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { BLOG_PAGE_SIZE } from "@/lib/blog";
import { shareExists } from "@/lib/media";

/**
 * Next.js 16 Proxy — keeps the admin area invisible.
 *
 * - Without a valid, signed admin session every /admin… URL shows the normal 404 page
 *   (no redirect to a login page, nothing that tells a scanner an admin exists).
 * - Login stays reachable at /admin/login — or, if ADMIN_LOGIN_PATH is set (e.g. "door-7f3k"),
 *   ONLY at that secret address; /admin/login then 404s too.
 * - The session is fully re-checked (signature, expiry and session epoch) by requireAdmin()
 *   on every admin page and Server Action; this is the fast first gate.
 */
const LOGIN = "/admin/login";
const HIDDEN = "/__not-found"; // any path with no route → the site's 404 page with a 404 status

const secretLogin = () => (process.env.ADMIN_LOGIN_PATH ?? "").replace(/^\/+|\/+$/g, "");

/**
 * Signature, format, expiry AND the session epoch (one small database read): a cookie from before
 * "Sign out" or a password change gets the same plain 404 as a stranger — not even the admin frame.
 */
async function sessionValid(raw: string | undefined) {
  const secret = process.env.ADMIN_SECRET ?? "";
  if (!raw || raw.length > 300 || secret.length < 32) return false;
  const i = raw.lastIndexOf(".");
  if (i < 0) return false;
  const payload = raw.slice(0, i);
  const sig = Buffer.from(raw.slice(i + 1));
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("base64url"));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return false;
  const [version, , , expiresRaw, epoch = ""] = payload.split(".");
  const expires = Number(expiresRaw);
  if (version !== "v2" || !Number.isFinite(expires) || expires <= Date.now()) return false;
  if (!db) return false;
  try {
    const [row] = await db.select({ value: schema.settings.value }).from(schema.settings).where(eq(schema.settings.key, "auth.sessionEpoch")).limit(1);
    const current = Buffer.from(row?.value || "0");
    const given = Buffer.from(epoch);
    return current.length === given.length && timingSafeEqual(current, given);
  } catch {
    return false; // can't verify → treat as signed out
  }
}

// Exactly the same response as any unknown URL: fetch the site's real 404 and pass it through
// (no rewrite headers or admin-only headers a scanner could fingerprint).
const DROP = new Set(["content-encoding", "content-length", "transfer-encoding", "connection", "keep-alive", "link", "x-middleware-rewrite"]);
/** Request headers that change how Next answers an unknown URL (page vs. in-app navigation data, bots…). */
const FORWARD = ["accept", "accept-language", "user-agent", "rsc", "next-router-prefetch", "next-router-segment-prefetch", "next-router-state-tree", "next-url"];
async function hide(req: NextRequest) {
  const probe = `${HIDDEN}-${randomBytes(6).toString("hex")}`;
  try {
    const headers = new Headers();
    for (const h of FORWARD) {
      const v = req.headers.get(h);
      if (v) headers.set(h, v);
    }
    // Same query string too (e.g. ?_rsc=…), so even in-app navigation requests get the normal "unknown URL" answer.
    const r = await fetch(new URL(`${probe}${req.nextUrl.search}`, req.url), { cache: "no-store", headers });
    const out = new Headers();
    r.headers.forEach((v, k) => !DROP.has(k) && out.set(k, v));
    // Put the visitor's own path back, so the page reads exactly like any other unknown address.
    // (A replacer function — a plain string would treat "$'" or "$&" in the path as patterns.)
    const path = req.nextUrl.pathname;
    const body = (await r.text()).replaceAll(probe, () => path);
    return new NextResponse(body, { status: 404, headers: out });
  } catch {
    return new NextResponse("Not Found", { status: 404 });
  }
}

/**
 * The path as the router will see it. Next.js also serves the decoded form of an encoded path
 * ("/%61dmin" → "/admin"), so every admin check must look at the decoded path too.
 * null = malformed encoding.
 */
function decodedPath(pathname: string): string | null {
  try {
    let p = pathname;
    for (let i = 0; i < 3 && p.includes("%"); i++) p = decodeURIComponent(p); // also catches double encoding
    return p.replace(/\/{2,}/g, "/");
  } catch {
    return null;
  }
}

/** Admin responses: never cached, never indexed. */
function adminNext() {
  const res = NextResponse.next();
  res.headers.set("Cache-Control", "no-store, max-age=0");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export async function proxy(req: NextRequest) {
  const raw = req.nextUrl.pathname;

  // Mangled post links (a tracker glued "&gsessionid=…" onto the path instead of "?…", and search engines
  // indexed them as "Not found"): send a permanent redirect to the real post.
  const mangled = raw.match(/^(\/blog\/[a-z0-9-]+)(?:&|%26|;)/i);
  if (mangled) return NextResponse.redirect(new URL(mangled[1], req.url), 301);

  // /blog?page=… must be a plain 1–999 (same rule as the page), and not past the last page. These get a real 404
  // status here, before the page starts streaming (a streamed page can't change its status afterwards).
  if (raw === "/blog" && (await blogPageMissing(req))) return hide(req);

  const door = secretLogin();

  // Secret login address → serve the login page (exact, un-encoded match only).
  if (door && (raw === `/${door}` || raw === `/${door}/`)) {
    const res = NextResponse.rewrite(new URL(LOGIN, req.url));
    res.headers.set("Cache-Control", "no-store, max-age=0");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  // Shared files: a link to a file that doesn't exist (deleted, mistyped) gets a real 404 status before
  // the viewer page starts streaming (a streamed page can't change its status afterwards).
  if (raw === "/files" || raw.startsWith("/files/")) {
    const m = /^\/files\/([ivr])\/([^/]+?)(\/raw)?\/?$/.exec(raw);
    const exists = m ? await shareExists(m[1], m[2]) : false;
    if (exists === false) return m?.[3] ? new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } }) : hide(req);
    return NextResponse.next();
  }

  const decoded = decodedPath(raw);
  if (decoded === null) return /admin/i.test(raw) ? hide(req) : NextResponse.next(); // malformed encoding
  const pathname = decoded.toLowerCase().startsWith("/admin") ? decoded : raw;
  const isAdminPath = (p: string) => p.toLowerCase() === "/admin" || p.toLowerCase().startsWith("/admin/");
  if (!isAdminPath(pathname)) return NextResponse.next();
  // Admin pages are only ever served from their plain address — an encoded one is just an unknown URL.
  if (pathname !== raw) return hide(req);

  if (pathname === LOGIN || pathname.startsWith(`${LOGIN}/`)) {
    if (door) return hide(req); // only the secret address works
    return adminNext();
  }

  if (!(await sessionValid(req.cookies.get("admin_session")?.value))) {
    if (pathname === "/admin/linkedin/callback") return linkedinBounce(req);
    return hide(req);
  }
  return adminNext();
}

/**
 * True when /blog?page=N can't exist: junk (0, -1, abc, 1e3, 99999…) or a number past the last page.
 * The page-count check (one small COUNT) runs only for full page loads of page 2+ of the plain or topic list:
 * in-app navigations and prefetches skip it (the page itself handles those), and so do searches (never indexed).
 * Same counting as content.ts: 9 per page, plus the featured post on page 1 of the plain list.
 */
async function blogPageMissing(req: NextRequest): Promise<boolean> {
  const sp = req.nextUrl.searchParams;
  const raw = sp.get("page") ?? "";
  if (raw === "") return false;
  if (!/^[1-9]\d{0,2}$/.test(raw)) return true;
  const page = Number(raw);
  if (page === 1 || sp.get("q")?.trim() || !db || req.headers.has("rsc") || req.headers.has("next-router-prefetch")) return false;
  const tag = (sp.get("tag") ?? "").trim().slice(0, 80);
  try {
    const res = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from ${schema.posts}
      where ${schema.posts.published} = true and ${schema.posts.publishedAt} <= now()
        and (${tag}::text = '' or exists (select 1 from unnest(${schema.posts.tags}) t where lower(t) = lower(${tag}::text)))`);
    const total = Number(res.rows[0]?.n ?? 0);
    const pages = Math.max(1, Math.ceil(Math.max(0, total - (tag ? 0 : 1)) / BLOG_PAGE_SIZE));
    return page > pages;
  } catch {
    return false; // can't check → let the page decide
  }
}

/**
 * Coming back from LinkedIn's sign-in: the admin cookie is SameSite=Strict, so the browser leaves it off
 * this cross-site arrival. If the one-time state cookie set by /admin/linkedin/connect matches, answer with
 * a same-site reload of the same address (which does carry the admin cookie). Anything else → plain 404.
 */
function linkedinBounce(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const want = Buffer.from(req.cookies.get("li_oauth_state")?.value ?? "");
  const got = Buffer.from(q.get("state") ?? "");
  if (q.has("bounce") || !want.length || want.length !== got.length || !timingSafeEqual(want, got)) return hide(req);
  const next = new URL(req.nextUrl);
  next.searchParams.set("bounce", "1");
  const href = `${next.pathname}${next.search}`.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return new NextResponse(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${href}"><title>Connecting…</title>`, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" },
  });
}

export const config = {
  // Admin routes, shared files (/files/…, whose names end in an extension), and top-level paths (for the
  // optional secret login address). Other static files are skipped.
  matcher: ["/admin", "/admin/:path*", "/files/:path*", "/((?!_next/|api/|.*\\.[a-z0-9]+$).*)"],
};
