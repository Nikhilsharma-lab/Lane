import { foreignKey, index, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { requests } from "./requests";
import { organizations, profiles } from "./users";

/**
 * Migration 0062 (#621). Each Request's subscriber list: one row per person per Request per workspace, subscribed or
 * unsubscribed. An unsubscribed row is kept, so other people's activity can't subscribe someone again.
 * src/lib/request-subscriptions.ts owns the rules.
 */
export const requestSubscriptions = pgTable(
  "request_subscriptions",
  {
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    state: text("state").$type<"subscribed" | "unsubscribed">().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.requestId, t.userId] }),
    foreignKey({ columns: [t.orgId, t.requestId], foreignColumns: [requests.orgId, requests.id] }).onDelete("cascade"),
    index("request_subscriptions_user_idx").on(t.userId),
  ],
);
