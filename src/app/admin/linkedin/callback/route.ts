import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { isAdmin } from "@/lib/auth";
import { linkedinConnect } from "@/lib/linkedin";
import { audit } from "@/lib/security";

/**
 * GET /admin/linkedin/callback?code=…&state=… — LinkedIn sends you back here after you allow access.
 * Only for a signed-in admin whose one-time state cookie matches; everyone else gets a plain 404.
 */
const notFound = () => new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
const back = (q: string) =>
  new Response(null, {
    status: 302,
    headers: {
      Location: `/admin/autoblog?${q}`,
      "Cache-Control": "no-store",
      "Set-Cookie": "li_oauth_state=; Path=/admin/linkedin; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    },
  });

export async function GET(req: Request) {
  await connection();
  if (!(await isAdmin())) return notFound();
  const q = new URL(req.url).searchParams;
  const expected = Buffer.from((await cookies()).get("li_oauth_state")?.value ?? "");
  const given = Buffer.from(q.get("state") ?? "");
  if (!expected.length || expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return back(`linkedin_error=${encodeURIComponent("The LinkedIn sign-in expired or didn't match — try Connect LinkedIn again.")}`);
  }
  if (q.get("error")) return back(`linkedin_error=${encodeURIComponent((q.get("error_description") || q.get("error") || "LinkedIn sign-in was cancelled.").slice(0, 200))}`);
  const code = q.get("code");
  if (!code) return back(`linkedin_error=${encodeURIComponent("LinkedIn didn't send a sign-in code.")}`);
  try {
    const t = await linkedinConnect(code);
    await audit("linkedin_connected", true, t.name);
    return back("linkedin=connected");
  } catch (err) {
    await audit("linkedin_connected", false, (err as Error).message.slice(0, 200));
    return back(`linkedin_error=${encodeURIComponent((err as Error).message.slice(0, 200))}`);
  }
}
