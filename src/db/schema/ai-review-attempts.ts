import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Migration 0056. One row per AI review a person was allowed; src/lib/rate-limit.ts counts the last 60 seconds and
 * deletes older rows. `userId` is the session's user id, deliberately without a foreign key.
 */
export const aiReviewAttempts = pgTable(
  "ai_review_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_review_attempts_user_idx").on(t.userId, t.attemptedAt),
    index("ai_review_attempts_attempted_at_idx").on(t.attemptedAt),
  ],
);
