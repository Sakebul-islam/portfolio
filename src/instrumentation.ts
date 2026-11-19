/**
 * Runs once when the server starts. Node-only code lives in its own module so the
 * Edge build never sees `node:crypto` (see src/lib/autoblog/dev-clock.ts).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "development") {
    const { startDevClock } = await import("./lib/autoblog/dev-clock");
    startDevClock();
  }
}
