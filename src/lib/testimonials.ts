/**
 * Client testimonials shown on the homepage. Cached with "use cache"; admin actions call updateTag(TESTIMONIALS_TAG).
 * Only approved ones are ever read here — the private email never leaves the database.
 */
import { desc, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db, schema } from "@/db";

export const TESTIMONIALS_TAG = "testimonials";

export type Testimonial = {
  id: string;
  name: string;
  role: string;
  company: string;
  text: string;
  rating: number;
  featured: boolean;
};

/** Up to 9 approved testimonials: featured first, then newest. */
export async function getApprovedTestimonials(): Promise<Testimonial[]> {
  "use cache";
  cacheLife("content");
  cacheTag(TESTIMONIALS_TAG);
  if (!db) return [];
  try {
    return await db
      .select({
        id: schema.testimonials.id,
        name: schema.testimonials.name,
        role: schema.testimonials.role,
        company: schema.testimonials.company,
        text: schema.testimonials.text,
        rating: schema.testimonials.rating,
        featured: schema.testimonials.featured,
      })
      .from(schema.testimonials)
      .where(eq(schema.testimonials.status, "approved"))
      .orderBy(desc(schema.testimonials.featured), desc(schema.testimonials.createdAt))
      .limit(9);
  } catch (err) {
    console.error("[testimonials]", err);
    cacheLife("seconds"); // a database error isn't "no testimonials" — retry soon
    return [];
  }
}
