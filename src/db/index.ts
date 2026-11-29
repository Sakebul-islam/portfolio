import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";
import { meteredFetch } from "./usage";

/**
 * Neon serverless Postgres via HTTP. `db` is null until DATABASE_URL is set —
 * every reader falls back to the static content in src/lib/data.ts in that case.
 */
const url = process.env.DATABASE_URL;

// Every query's response size is counted (Admin → Dashboard shows the month's database transfer).
if (url) neonConfig.fetchFunction = meteredFetch(url);

export const db = url ? drizzle({ client: neon(url), schema }) : null;
export const hasDb = Boolean(db);
export { schema };
