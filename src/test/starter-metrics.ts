import type postgres from "postgres";
import type { StarterMetricKey } from "@/lib/metric-definition-rules";

/** The seven starter metrics as Lane added them before #530 (migration 0038 and the library's old first read). */
export const STARTER_METRICS: { key: StarterMetricKey; name: string; unit: string; howCounted: string }[] = [
  {
    key: "conversion",
    name: "Conversion rate",
    unit: "percent",
    howCounted: "Share of people who start the step and finish it, within the measurement window.",
  },
  {
    key: "adoption",
    name: "Feature adoption rate",
    unit: "percent",
    howCounted: "Share of active users who use the feature at least once within the measurement window.",
  },
  {
    key: "error",
    name: "User error rate",
    unit: "percent",
    howCounted: "Share of people who hit an error while doing the task, within the measurement window.",
  },
  {
    key: "support",
    name: "Support contact rate",
    unit: "percent",
    howCounted: "Share of users who contact support about this area, within the measurement window.",
  },
  {
    key: "csat",
    name: "Customer satisfaction",
    unit: "percent",
    howCounted: "Share of survey responses that rate their experience as satisfied.",
  },
  {
    key: "duration",
    name: "Median time to convert",
    unit: "seconds",
    howCounted: "Median time from starting the step to finishing it.",
  },
  {
    key: "events",
    name: "Action count",
    unit: "count",
    howCounted: "Number of times people take the action within the measurement window.",
  },
];

/**
 * Gives a workspace the seven starter metrics as Lane added them before #530: made by no one, each with a creation
 * entry by Lane. New workspaces start empty now; pilot workspaces may still have them. Returns their ids by key.
 */
export async function seedStarterMetrics(sql: postgres.Sql, orgId: string): Promise<Record<StarterMetricKey, string>> {
  const rows = await sql<{ id: string; starter_key: StarterMetricKey }[]>`
    with added as (
      insert into metric_definitions (org_id, name, unit, how_counted, starter_key, created_by)
      select ${orgId}, s.name, s.unit, s.how_counted, s.key, null
      from jsonb_to_recordset(${sql.json(STARTER_METRICS.map(({ key, name, unit, howCounted }) => ({ key, name, unit, how_counted: howCounted })))}::jsonb)
        as s(key text, name text, unit text, how_counted text)
      returning id, org_id, name, unit, link, how_counted, starter_key
    ), history as (
      insert into metric_definition_history (org_id, definition_id, revision, kind, before, after, author_id)
      select org_id, id, 1, 'created', null, jsonb_build_object('name', name, 'unit', unit, 'link', link,
        'howCounted', how_counted, 'archivedAt', null, 'mergedIntoId', null), null
      from added
    )
    select id, starter_key from added`;
  return Object.fromEntries(rows.map((row) => [row.starter_key, row.id])) as Record<StarterMetricKey, string>;
}
