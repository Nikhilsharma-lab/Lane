import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import type { StandardMetricKey } from "@/lib/standard-metrics";
import { organizations, profiles } from "./users";

/**
 * Migration 0059 (#531). The Standard metrics a person switched off in a workspace (Settings → Metrics, #510): one
 * row each, and no row is on. They leave only that person's metric popup in that workspace.
 */
export const standardMetricsSwitchedOff = pgTable(
  "standard_metrics_switched_off",
  {
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    metricKey: text("metric_key").$type<StandardMetricKey>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.userId, t.metricKey] }),
    index("standard_metrics_switched_off_user_idx").on(t.userId),
    check(
      "standard_metrics_switched_off_key_check",
      sql`${t.metricKey} in ('task_completion', 'time_on_task', 'error_rate', 'conversion', 'feature_adoption', 'csat', 'retention')`,
    ),
  ],
);
