import { pgTable, pgEnum, text, uuid, timestamp, index, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { profiles } from "./users";
import { organizations } from "./users";
import { requests } from "./requests";

export const notificationTypeEnum = pgEnum("notification_type", [
  "request_picked_up",
  "comment_added",
  "request_done",
  "invite_accepted",
  "review_requested",
  "review_responded",
  "review_looks_good",
  "review_concern",
  "review_reset",
  // Reminders (0034), retired by 0040 (#205): notifications_retired_reminder_check refuses them. Postgres
  // keeps enum values, so they stay listed; Needs-you items are worked out from Request state instead.
  "release_reminder",
  "result_due_soon",
  "result_due",
  "result_overdue",
  // #622 (0063): Release recorded, Closed, a handover, taken on and a waiting Guest submission; mentions (#623). The app
  // writes no taken_on or guest_submitted since Guest submissions retired (#664), and 0066 (#668) refuses them:
  // notifications_retired_guest_kind_check. Postgres keeps enum values, so they stay listed.
  "mentioned",
  "release_recorded",
  "request_closed",
  "handed_over",
  "taken_on",
  "guest_submitted",
]);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull(),
    requestId: uuid("request_id").references(() => requests.id, {
      onDelete: "cascade",
    }),
    /** Who caused it. */
    actorId: text("actor_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** A reviewer's question, or the reason for a concern. */
    detail: text("detail"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdIdx: index("notifications_user_id_idx").on(table.userId),
    userUnreadIdx: index("notifications_user_unread_idx").on(table.userId, table.readAt),
    retiredReminderCheck: check(
      "notifications_retired_reminder_check",
      sql`${table.type} NOT IN ('release_reminder','result_due_soon','result_due','result_overdue')`,
    ),
    retiredGuestKindCheck: check(
      "notifications_retired_guest_kind_check",
      sql`${table.type} NOT IN ('taken_on','guest_submitted')`,
    ),
  }),
);

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
