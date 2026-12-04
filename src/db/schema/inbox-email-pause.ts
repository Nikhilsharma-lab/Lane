import { sql } from "drizzle-orm";
import { boolean, check, pgTable, timestamp } from "drizzle-orm/pg-core";

/** Migration 0056. At most one row: Inbox email holds until `pausedUntil` (src/lib/email-pause.ts). */
export const inboxEmailPause = pgTable(
  "inbox_email_pause",
  {
    id: boolean("id").primaryKey().default(true),
    pausedUntil: timestamp("paused_until", { withTimezone: true }).notNull(),
  },
  (t) => [check("inbox_email_pause_one_row", sql`${t.id}`)],
);
