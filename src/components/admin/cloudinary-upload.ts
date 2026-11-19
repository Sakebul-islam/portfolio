"use client";
import { getUploadSignature } from "@/app/admin/actions";

/** Signed browser → Cloudinary upload into portfolio/<folder>. Returns the delivery URL. */
export async function uploadToCloudinary(file: Blob, folder: "blog" | "projects", filename = "image") {
  const sig = await getUploadSignature(folder);
  if ("error" in sig) throw new Error(sig.error);
  const body = new FormData();
  body.append("file", file, filename);
  body.append("api_key", sig.apiKey);
  body.append("timestamp", String(sig.timestamp));
  body.append("folder", sig.folder);
  body.append("signature", sig.signature);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloud}/image/upload`, { method: "POST", body });
  const out = await res.json();
  if (!res.ok) throw new Error(out?.error?.message || "Upload failed");
  return { url: out.secure_url as string, width: out.width as number, height: out.height as number, bytes: out.bytes as number };
}
