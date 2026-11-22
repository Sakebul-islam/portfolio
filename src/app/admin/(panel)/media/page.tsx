import { connection } from "next/server";
import { PageHead } from "@/components/admin/PageHead";
import MediaLibrary from "@/components/admin/media/MediaLibrary";
import { requireAdmin } from "@/lib/auth";
import { creds } from "@/lib/cloudinary";
import { listMedia, type MediaItem } from "@/lib/media";

// Admin data is always live, so this route renders per request (no instant prefetch shell).
export const instant = false;

export default async function MediaPage() {
  await requireAdmin(); // full session check (signature, expiry, sign-out epoch) — never rely on the proxy alone
  await connection(); // live data
  const ready = Boolean(await creds());
  let items: MediaItem[] = [];
  let error = "";
  if (ready) {
    try {
      items = await listMedia();
    } catch (err) {
      error = (err as Error).message;
    }
  }
  return (
    <>
      <PageHead title="Media" />
      <p className="-mt-4 mb-8 max-w-3xl text-sm text-dim">
        Upload images, video, audio and documents, and share them with a link on your own domain. Files are stored in Cloudinary (portfolio/media) and
        checked by their real content before they&apos;re kept.
      </p>
      <MediaLibrary initial={items} ready={ready} error={error} />
    </>
  );
}
