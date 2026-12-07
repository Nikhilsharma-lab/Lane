import type postgres from "postgres";
import { withE2EDatabase } from "./database";

/**
 * A Metric definition as a person might have added it. A new workspace's library starts empty (#530), so a spec that
 * picks a metric adds the one it needs first.
 */
export type SeededMetric = { name: string; unit: "percent" | "count" | "seconds" | "minutes"; howCounted?: string };

export const CONVERSION_RATE: SeededMetric = {
  name: "Conversion rate",
  unit: "percent",
  howCounted: "Share of people who start the step and finish it, within the measurement window.",
};

/**
 * The starter metric "Conversion rate" as Lane added it to every workspace before #530 (made by no one). A Request
 * whose older plan (v2–v4) names the built-in key `conversion` comes from such a workspace, and resolves to it in the
 * goal editor and on Impact. Adds nothing if the workspace already has it.
 */
export async function seedConversionStarter(sql: postgres.Sql, orgId: string): Promise<void> {
  await sql`
    WITH added AS (
      INSERT INTO metric_definitions (org_id, name, unit, how_counted, starter_key, created_by)
      VALUES (${orgId}, ${CONVERSION_RATE.name}, 'percent', ${CONVERSION_RATE.howCounted!}, 'conversion', NULL)
      ON CONFLICT DO NOTHING
      RETURNING id, org_id, name, unit, link, how_counted
    )
    INSERT INTO metric_definition_history (org_id, definition_id, revision, kind, before, after, author_id)
    SELECT org_id, id, 1, 'created', NULL, jsonb_build_object('name', name, 'unit', unit, 'link', link,
      'howCounted', how_counted, 'archivedAt', NULL, 'mergedIntoId', NULL), NULL
    FROM added
  `;
}

/** Adds definitions to a workspace's Metrics library by SQL, made by `userId`. Returns their ids, in order. */
export async function seedMetricDefinitions(
  orgId: string,
  userId: string,
  metrics: SeededMetric[] = [CONVERSION_RATE],
): Promise<string[]> {
  return withE2EDatabase(async (sql) => {
    const ids: string[] = [];
    for (const { name, unit, howCounted } of metrics) {
      const [row] = await sql<{ id: string }[]>`
        WITH added AS (
          INSERT INTO metric_definitions (org_id, name, unit, how_counted, created_by)
          VALUES (${orgId}, ${name}, ${unit}, ${howCounted ?? null}, ${userId})
          RETURNING id, org_id, name, unit, link, how_counted, created_by
        ), history AS (
          INSERT INTO metric_definition_history (org_id, definition_id, revision, kind, before, after, author_id)
          SELECT org_id, id, 1, 'created', NULL, jsonb_build_object('name', name, 'unit', unit, 'link', link,
            'howCounted', how_counted, 'archivedAt', NULL, 'mergedIntoId', NULL), created_by
          FROM added
        )
        SELECT id FROM added
      `;
      ids.push(row.id);
    }
    return ids;
  });
}
