"use server";
import { eq } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { isUuid } from "@/lib/ids";
import { audit } from "@/lib/security";
import { TESTIMONIALS_TAG } from "@/lib/testimonials";

type Result = { ok?: boolean; error?: string };
const STATUSES = ["pending", "approved", "rejected"] as const;
type Status = (typeof STATUSES)[number];

function need() {
  if (!db) throw new Error("Database not connected.");
  return db;
}

/** Homepage section + admin list both refresh right away. */
function changed() {
  updateTag(TESTIMONIALS_TAG);
  revalidatePath("/admin/testimonials");
}

const fail = (err: unknown): Result => ({ error: (err as Error)?.message || "Something went wrong." });
const oneLine = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max);

export async function setTestimonialStatus(id: string, status: Status): Promise<Result> {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid testimonial." };
  if (!STATUSES.includes(status)) return { error: "Invalid status." };
  try {
    await need()
      .update(schema.testimonials)
      .set(status === "approved" ? { status, approvedAt: new Date() } : { status, featured: false, approvedAt: null })
      .where(eq(schema.testimonials.id, id));
  } catch (err) {
    return fail(err);
  }
  await audit(`testimonial_${status}`, true);
  changed();
  return { ok: true };
}

export async function setTestimonialFeatured(id: string, featured: boolean): Promise<Result> {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid testimonial." };
  try {
    await need().update(schema.testimonials).set({ featured: Boolean(featured) }).where(eq(schema.testimonials.id, id));
  } catch (err) {
    return fail(err);
  }
  changed();
  return { ok: true };
}

export async function updateTestimonial(
  id: string,
  input: { name: string; role: string; company: string; text: string; rating: number },
): Promise<Result> {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid testimonial." };
  const name = oneLine(input?.name, 80);
  const role = oneLine(input?.role, 80);
  const company = oneLine(input?.company, 80);
  const text = String(input?.text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const rating = Number(input?.rating);
  if (name.length < 2) return { error: "Name is required." };
  if (text.length < 10) return { error: "The testimonial text is too short." };
  if (text.length > 1000) return { error: "Please keep the text under 1,000 characters." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Rating must be 1–5." };
  try {
    await need().update(schema.testimonials).set({ name, role, company, text, rating }).where(eq(schema.testimonials.id, id));
  } catch (err) {
    return fail(err);
  }
  await audit("testimonial_edited", true);
  changed();
  return { ok: true };
}

export async function deleteTestimonial(id: string): Promise<Result> {
  await requireAdmin();
  if (!isUuid(id)) return { error: "Invalid testimonial." };
  try {
    await need().delete(schema.testimonials).where(eq(schema.testimonials.id, id));
  } catch (err) {
    return fail(err);
  }
  await audit("testimonial_deleted", true);
  changed();
  return { ok: true };
}
