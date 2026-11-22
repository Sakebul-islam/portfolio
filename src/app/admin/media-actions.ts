"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { audit, clientInfo, rateLimit, waitText } from "@/lib/security";
import { MEDIA_FOLDER, deleteMedia, listMedia, signUpload, verifyUpload, type MediaItem } from "@/lib/media";
import type { ResourceType } from "@/lib/media-types";

type Fail = { error: string };
const isResource = (v: unknown): v is ResourceType => v === "image" || v === "video" || v === "raw";
const isPublicId = (v: unknown): v is string => typeof v === "string" && v.length <= 200 && v.startsWith(`${MEDIA_FOLDER}/`);

/**
 * Step 1 of an upload: the browser sends the file name, size and its first 4 KB (base64). The server
 * re-checks them and returns signed, single-use Cloudinary parameters (name chosen by the server).
 */
export async function prepareMediaUpload(fileName: unknown, size: unknown, headB64: unknown): Promise<Fail | Awaited<ReturnType<typeof signUpload>>> {
  await requireAdmin();
  if (typeof fileName !== "string" || fileName.length > 200 || typeof size !== "number" || typeof headB64 !== "string" || headB64.length > 8000) {
    return { error: "Bad request." };
  }
  const { ip } = await clientInfo();
  const limit = await rateLimit(`media-upload:${ip}`, 60, 3600);
  if (!limit.ok) return { error: `Upload limit reached — try again in ${waitText(limit.retryAfterSec)}.` };
  try {
    return await signUpload(fileName, size, new Uint8Array(Buffer.from(headB64, "base64")));
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** Step 2: after the browser's upload — re-check what was stored (deleted at once if it doesn't pass). */
export async function finishMediaUpload(resource: unknown, publicId: unknown): Promise<Fail | { item: MediaItem }> {
  await requireAdmin();
  if (!isResource(resource) || !isPublicId(publicId)) return { error: "Bad request." };
  try {
    const item = await verifyUpload(resource, publicId);
    await audit("media_uploaded", true, `${item.name} · ${Math.round(item.bytes / 1024)} KB`);
    revalidatePath("/admin/media");
    return { item };
  } catch (err) {
    await audit("media_rejected", false, `${publicId}: ${(err as Error).message}`.slice(0, 280));
    return { error: (err as Error).message };
  }
}

export async function getMediaLibrary(): Promise<Fail | { items: MediaItem[] }> {
  await requireAdmin();
  try {
    return { items: await listMedia() };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function removeMedia(resource: unknown, publicId: unknown): Promise<Fail | { ok: true }> {
  await requireAdmin();
  if (!isResource(resource) || !isPublicId(publicId)) return { error: "Bad request." };
  try {
    await deleteMedia(resource, publicId);
    await audit("media_deleted", true, publicId);
    revalidatePath("/admin/media");
    return { ok: true };
  } catch (err) {
    return { error: (err as Error).message };
  }
}
