import "server-only";

import { and, eq } from "drizzle-orm";
import { db, standardMetricsSwitchedOff } from "@/db";
import type { WorkspacePerson } from "./auth-guard";
import { STANDARD_METRIC_KEYS, type StandardMetricKey } from "./standard-metrics";

/**
 * #531: each person's Standard metric switches, per workspace (Settings → Metrics, #510). A stored row means
 * switched off; no row is on, so every Standard metric starts on, including one added later. A switch changes only
 * that person's metric popup in that workspace: Settings' Add metric, teammates and Metric definitions ignore it.
 */
export async function switchedOffStandardMetrics({ orgId, userId }: WorkspacePerson): Promise<StandardMetricKey[]> {
  const rows = await db
    .select({ key: standardMetricsSwitchedOff.metricKey })
    .from(standardMetricsSwitchedOff)
    .where(and(eq(standardMetricsSwitchedOff.orgId, orgId), eq(standardMetricsSwitchedOff.userId, userId)));
  const off = new Set(rows.map((row) => row.key));
  return STANDARD_METRIC_KEYS.filter((key) => off.has(key));
}

/** The Standard metrics this person's popup lists in this workspace, in list order: the ones left on. */
export async function standardMetricsSwitchedOn(person: WorkspacePerson): Promise<StandardMetricKey[]> {
  const off = new Set(await switchedOffStandardMetrics(person));
  return STANDARD_METRIC_KEYS.filter((key) => !off.has(key));
}

/** Sets one switch for this person in this workspace; the caller has already checked who they are. */
export async function setStandardMetricSwitch({ orgId, userId }: WorkspacePerson, key: StandardMetricKey, on: boolean) {
  if (on)
    await db
      .delete(standardMetricsSwitchedOff)
      .where(
        and(
          eq(standardMetricsSwitchedOff.orgId, orgId),
          eq(standardMetricsSwitchedOff.userId, userId),
          eq(standardMetricsSwitchedOff.metricKey, key),
        ),
      );
  else await db.insert(standardMetricsSwitchedOff).values({ orgId, userId, metricKey: key }).onConflictDoNothing();
}
