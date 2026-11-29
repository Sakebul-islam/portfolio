import { connection } from "next/server";
import { isAdmin } from "@/lib/auth";
import { backupFileName, createBackup, isBackupId, signedDownloadUrl } from "@/lib/features/backups";
import { audit, clientInfo, rateLimit } from "@/lib/security";

/**
 * GET /admin/backup-download          → a fresh backup of the database as a JSON download
 * GET /admin/backup-download?id=…     → redirect to a short-lived signed Cloudinary link for that cloud backup
 *
 * Lives under /admin so the session cookie (path=/admin) is sent; strangers get a plain 404.
 */
const notFound = () => new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  await connection(); // always request-time (cookies + live data)
  if (!(await isAdmin())) return notFound();

  const id = new URL(req.url).searchParams.get("id");
  if (id !== null) {
    if (!isBackupId(id)) return notFound();
    try {
      const url = await signedDownloadUrl(id, 120); // short-lived: it passes through the browser's history
      await audit("backup_downloaded", true, id);
      return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
    } catch (err) {
      return new Response((err as Error).message, { status: 500, headers: { "Cache-Control": "no-store" } });
    }
  }

  const { ip } = await clientInfo();
  const limit = await rateLimit(`backup-download:${ip}`, 30, 3600);
  if (!limit.ok) return new Response("Too many downloads — try again later.", { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } });

  try {
    const data = await createBackup();
    const body = JSON.stringify(data);
    await audit("backup_downloaded", true, `fresh · ${Math.round(Buffer.byteLength(body) / 1024)} KB`);
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${backupFileName(new Date(data.createdAt))}"`,
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch (err) {
    await audit("backup_failed", false, `download · ${(err as Error).message}`);
    return new Response(`Backup failed: ${(err as Error).message}`, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
