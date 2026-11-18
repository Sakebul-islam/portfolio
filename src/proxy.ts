import { NextResponse, type NextRequest } from "next/server";

/**
 * Next.js 16 Proxy (formerly Middleware): bounce visitors without a session cookie
 * away from /admin before anything renders. The cookie's signature is still fully
 * verified by requireAdmin() in the admin layout and in every Server Action.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("admin_session")) {
    const url = new URL("/admin/login", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin", "/admin/((?!login).*)"],
};
