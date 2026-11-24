import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { isAdmin } from "@/lib/auth";
import { linkedinAuthUrl } from "@/lib/linkedin";

/**
 * GET /admin/linkedin/connect → LinkedIn's sign-in page (Admin → Auto-blog → "Connect LinkedIn").
 * A one-time state value in a short-lived cookie proves the answer at /admin/linkedin/callback is ours.
 * Strangers get a plain 404, like every other admin URL.
 */
const notFound = () => new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  await connection();
  if (!(await isAdmin())) return notFound();
  const state = randomBytes(24).toString("base64url");
  try {
    const url = await linkedinAuthUrl(state);
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        "Cache-Control": "no-store",
        "Set-Cookie": `li_oauth_state=${state}; Path=/admin/linkedin; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  } catch (err) {
    return new Response(null, {
      status: 302,
      headers: { Location: `/admin/autoblog?linkedin_error=${encodeURIComponent((err as Error).message.slice(0, 200))}`, "Cache-Control": "no-store" },
    });
  }
}
