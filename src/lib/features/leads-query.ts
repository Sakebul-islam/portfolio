import { and, isNotNull, isNull, lt, lte, notInArray, or } from "drizzle-orm";
import type { messages } from "@/db/schema";

/**
 * Leads whose follow-up time has come and that haven't been reminded about *this* follow-up yet:
 * follow_up_at <= now, still open (not won/lost), and reminded_at is empty or older than follow_up_at
 * (so moving the follow-up to a new date reminds again).
 *
 * Kept free of app imports (the table is passed in) so it can be exercised by a plain Node script.
 */
export function dueFollowUpsWhere(m: typeof messages, now: Date) {
  return and(
    isNotNull(m.followUpAt),
    lte(m.followUpAt, now),
    notInArray(m.stage, ["won", "lost"]),
    or(isNull(m.remindedAt), lt(m.remindedAt, m.followUpAt)),
  );
}
