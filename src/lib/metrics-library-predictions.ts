import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { db, metricDefinitions } from "@/db";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import { savedMetricsOf } from "@/lib/saved-metrics";
import { isUuid } from "@/lib/uuid";
import { choiceOf, definitionColumns, isActive, workspaceDefinitions, type MetricsWorkspace } from "./metrics-library";
import type { MetricsLibraryRefusal } from "./metrics-library-changes";
import { definitionRefs, idArray, resolveWith } from "./metrics-library-resolve";

/**
 * What the prediction picker offers (#198): the workspace's active definitions, by name, plus any definition the
 * given saved prediction (the Request being edited, or a recovered draft) already names, even if archived or merged
 * since (marked `archived`). `saved` is, by position (0 the main metric, then guardrails), the definition each of its
 * metrics resolves to now, so an older plan can move onto v5 when it is edited.
 */
export async function predictionMetricChoices(
  workspace: MetricsWorkspace,
  impact: unknown,
): Promise<{ metrics: MetricChoice[]; saved: (MetricChoice | null)[] }> {
  const {
    resolved: [metrics],
    rows,
  } = await resolveWith(workspace, [impact], workspaceDefinitions(workspace.orgId));
  const named = new Set(definitionRefs(impact).map((ref) => ref.id));
  const saved: (MetricChoice | null)[] = [];
  for (const metric of metrics) saved[metric.position] = metric.definition ? choiceOf(metric.definition) : null;
  return {
    metrics: rows
      .filter((row) => isActive(row) || named.has(row.id) || metrics.some((metric) => metric.definition?.id === row.id))
      .map(choiceOf),
    saved: Array.from({ length: saved.length }, (_, position) => saved[position] ?? null),
  };
}

/** A prediction the library refuses to save, with the sentence to show; or the prediction to save. */
export type PredictionCheck = { impact: unknown } | MetricsLibraryRefusal;

const NOT_PICKABLE = "A metric on this goal isn’t in this workspace’s Metrics library. Pick it again.";

/**
 * Checks the metrics of a prediction about to be saved (#198). Every definition it names must be one of the workspace's,
 * in the unit the prediction was entered in, and active, unless `stored` (the Request's saved prediction, when editing)
 * already names it. Typed metrics are refused unless the Request already saved that exact one. Returns the prediction
 * with each definition's name copied as it is now, or as the Request saved it before, so the copy is the library's.
 */
export async function checkPredictionMetrics(
  workspace: MetricsWorkspace,
  impact: unknown,
  stored: unknown = null,
): Promise<PredictionCheck> {
  const typedBefore = new Set(
    savedMetricsOf(stored).flatMap(({ ref }) => (ref.kind === "typed" ? [JSON.stringify([ref.name, ref.unit])] : [])),
  );
  const typedNow = savedMetricsOf(impact).flatMap(({ ref }) =>
    ref.kind === "typed" && !typedBefore.has(JSON.stringify([ref.name, ref.unit])) ? [ref] : [],
  );
  if (typedNow.length) {
    // The older Metric and Verified result formats save the name of a metric picked from the library, not a reference.
    const legacy =
      typeof impact === "object" &&
      impact !== null &&
      ["metric", "verification"].includes(String((impact as { kind?: unknown }).kind));
    const active = legacy ? (await workspaceDefinitions(workspace.orgId)).filter(isActive) : [];
    const sameName = (a: string, b: string) =>
      a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
    const unitKey = (unit: string) => (unit.trim() === "%" ? "percent" : unit.trim().toLowerCase());
    if (!typedNow.every((ref) => active.some((row) => sameName(row.name, ref.name) && row.unit === unitKey(ref.unit))))
      return { error: "Pick each metric from the Metrics library." };
  }
  const refs = definitionRefs(impact);
  if (!refs.length) return { impact };
  if (refs.some((ref) => !isUuid(ref.id))) return { error: NOT_PICKABLE };
  const rows = await db
    .select(definitionColumns)
    .from(metricDefinitions)
    .where(
      and(
        eq(metricDefinitions.orgId, workspace.orgId),
        sql`${metricDefinitions.id} = any(${idArray(refs.map((ref) => ref.id))})`,
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const savedNames = new Map(definitionRefs(stored).map((ref) => [ref.id, ref.savedName]));
  for (const ref of refs) {
    const row = byId.get(ref.id);
    if (!row) return { error: NOT_PICKABLE };
    if (!isActive(row) && !savedNames.has(row.id))
      return {
        error: row.mergedIntoId
          ? `“${row.name}” was merged into another metric, so it can’t be picked for a new goal. Pick that one instead.`
          : `“${row.name}” is archived, so it can’t be picked for a new goal. Pick another metric.`,
      };
    if (row.unit !== ref.unit)
      return {
        error: `“${row.name}” is counted in ${metricUnitName(row.unit).toLowerCase()} now. Pick it again and enter the numbers in that unit.`,
      };
  }
  const copy = (metric: unknown) => {
    if (!metric || typeof metric !== "object" || (metric as { key?: unknown }).key !== "definition") return metric;
    const id = String((metric as { definitionId?: unknown }).definitionId);
    return { ...metric, name: savedNames.get(id) || byId.get(id)!.name };
  };
  const plan = impact as { primary: unknown; guardrails: unknown[] };
  return { impact: { ...plan, primary: copy(plan.primary), guardrails: plan.guardrails.map(copy) } };
}
