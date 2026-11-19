import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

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

function signedSessionLooksValid(raw: string | undefined) {
  const secret = process.env.ADMIN_SECRET ?? "";
  if (!raw || raw.length > 300 || secret.length < 32) return false;
  const i = raw.lastIndexOf(".");
  if (i < 0) return false;
  const payload = raw.slice(0, i);
  const sig = Buffer.from(raw.slice(i + 1));
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("base64url"));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return false;
  const expires = Number(payload.split(".")[3]);
  return Number.isFinite(expires) && expires > Date.now();
}

// Exactly the same response as any unknown URL: fetch the site's real 404 and pass it through
// (no rewrite headers or admin-only headers a scanner could fingerprint).
const DROP = new Set(["content-encoding", "content-length", "transfer-encoding", "connection", "keep-alive", "link", "x-middleware-rewrite"]);
async function hide(req: NextRequest) {
  const probe = `${HIDDEN}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    const r = await fetch(new URL(probe, req.url), { cache: "no-store", headers: { accept: req.headers.get("accept") ?? "text/html" } });
    const headers = new Headers();
    r.headers.forEach((v, k) => !DROP.has(k) && headers.set(k, v));
    // Put the visitor's own URL back, so the page reads exactly like any other unknown address.
    const body = (await r.text()).replaceAll(probe, req.nextUrl.pathname);
    return new NextResponse(body, { status: 404, headers });
  } catch {
    return new NextResponse("Not Found", { status: 404 });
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
  const { pathname } = req.nextUrl;
  const door = secretLogin();

  // Secret login address → serve the login page.
  if (door && (pathname === `/${door}` || pathname === `/${door}/`)) {
    const res = NextResponse.rewrite(new URL(LOGIN, req.url));
    res.headers.set("Cache-Control", "no-store, max-age=0");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  if (pathname !== "/admin" && !pathname.startsWith("/admin/")) return NextResponse.next();

  if (pathname === LOGIN || pathname.startsWith(`${LOGIN}/`)) {
    if (door) return hide(req); // only the secret address works
    return adminNext();
  }

  if (!signedSessionLooksValid(req.cookies.get("admin_session")?.value)) return hide(req);
  return adminNext();
}

export const config = {
  // Admin routes + top-level paths (for the optional secret login address). Static files are skipped.
  matcher: ["/admin", "/admin/:path*", "/((?!_next/|api/|.*\\.[a-z0-9]+$).*)"],
};
