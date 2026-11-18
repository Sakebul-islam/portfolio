import { connection } from "next/server";

/** Marks an admin route as request-time only (Cache Components). Render inside <Suspense>. */
export default async function RequestTime() {
  await connection();
  return null;
}
