import "server-only";

import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

import { db, metricDefinitionAliases, metricDefinitions } from "@/db";
import { STARTER_METRIC_KEYS } from "@/lib/metric-definition-rules";
import { savedMetricsOf, type SavedMetric } from "@/lib/saved-metrics";
import { isUuid } from "@/lib/uuid";
import {
  definitionOf,
  STARTER_METRICS,
  workspaceDefinitions,
  type DefinitionRow,
  type MetricDefinition,
  type MetricsWorkspace,
} from "./metrics-library";

export type ResolvedSavedMetric = SavedMetric & {
  /** The definition the saved metric counts under now (after any merge), or null if the library has none for it. */
  definition: MetricDefinition | null;
};

/**
 * Resolves the metrics saved on Requests to the workspace's current definitions, without rewriting anything (#200).
 * `impacts` are saved Expected impacts of any version: a Request's current one, its measurement draft, an older
 * Expected impact revision, or a closed result's `expected`. Returns, in the same order, each one's metrics
 * (`savedMetricsOf`) with their definition. A built-in or typed metric resolves through the mapping migration 0038
 * recorded; a built-in metric in its starter unit always resolves to the starter metric. A merged definition
 * resolves to the one it was merged into; an archived one still resolves. A typed metric the migration never saw
 * (only in a browser draft) resolves to null.
 */
export async function resolveSavedMetrics(
  workspace: MetricsWorkspace,
  impacts: readonly unknown[],
): Promise<ResolvedSavedMetric[][]> {
  return (await resolveWith(workspace, impacts)).resolved;
}

/** resolveSavedMetrics, also handing back the workspace's definitions it read (filled with the starters). */
export async function resolveWith(
  workspace: MetricsWorkspace,
  impacts: readonly unknown[],
  rowsRead?: Promise<DefinitionRow[]>,
): Promise<{ resolved: ResolvedSavedMetric[][]; rows: DefinitionRow[] }> {
  const found = impacts.map(savedMetricsOf);
  const refs = found.flat().map((metric) => metric.ref);
  if (!refs.length) return { resolved: found.map(() => []), rows: rowsRead ? await rowsRead : [] };
  const lookups = refs.map((ref, index) => ({
    i: index,
    builtin_key: ref.kind === "builtin" ? ref.key : null,
    typed_name: ref.kind === "typed" ? ref.name : null,
    unit: ref.unit,
  }));
  const [rows, aliases] = await Promise.all([
    rowsRead ?? workspaceDefinitions(workspace.orgId),
    db.execute<{ i: number; definition_id: string }>(sql`
      select r.i, a.definition_id from jsonb_to_recordset(${JSON.stringify(lookups)}::jsonb) as r(i int, builtin_key text, typed_name text, unit text)
      join ${metricDefinitionAliases} a on a.org_id = ${workspace.orgId} and a.unit = public.metric_alias_unit(r.unit)
       and (a.builtin_key = r.builtin_key or a.typed_name = public.metric_alias_name(r.typed_name))`),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const mapped = new Map(aliases.map((alias) => [Number(alias.i), alias.definition_id]));
  const current = (id: string | undefined) => {
    let row = id ? byId.get(id) : undefined;
    for (let hops = 0; row?.mergedIntoId && hops < byId.size; hops++) row = byId.get(row.mergedIntoId);
    return row ? definitionOf(row) : null;
  };
  let index = 0;
  const resolved = found.map((metrics) =>
    metrics.map((metric) => {
      const ref = metric.ref;
      // A v5 reference (#198) names its definition; only this workspace's resolve.
      if (ref.kind === "definition") {
        index++;
        return { ...metric, definition: current(ref.id) };
      }
      const starter =
        ref.kind === "builtin" && ref.unit === STARTER_METRICS[ref.key].unit
          ? rows.find((row) => row.starterKey === ref.key)?.id
          : undefined;
      return { ...metric, definition: current(mapped.get(index++) ?? starter) };
    }),
  );
  return { resolved, rows };
}

/** The v5 definition references in a saved prediction, with their positions (0 the main metric, then guardrails). */
export function definitionRefs(impact: unknown) {
  return savedMetricsOf(impact).flatMap((metric) =>
    metric.ref.kind === "definition" ? [{ ...metric, id: metric.ref.id, unit: metric.ref.unit }] : [],
  );
}

export const idArray = (ids: string[]) =>
  sql`array[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]`;

/**
 * The current name of every definition the saved predictions name (v5), after any merge, keyed by the reference
 * saved on the Request. Request pages show these; Request history keeps the copy saved with the prediction.
 * One statement, and none when nothing is named.
 */
export async function currentMetricNames(
  workspace: MetricsWorkspace,
  impacts: readonly unknown[],
): Promise<Record<string, string>> {
  const ids = [...new Set(impacts.flatMap((impact) => definitionRefs(impact).map((ref) => ref.id)))].filter((id) =>
    isUuid(id),
  );
  if (!ids.length) return {};
  const rows = await db.execute<{ id: string; name: string }>(sql`
    with recursive chain(id, at, hops) as (
      select d.id, d.id, 0 from ${metricDefinitions} d where d.org_id = ${workspace.orgId} and d.id = any(${idArray(ids)})
      union all
      select c.id, d.merged_into_id, c.hops + 1 from chain c join ${metricDefinitions} d on d.org_id = ${workspace.orgId} and d.id = c.at
      where d.merged_into_id is not null and c.hops < 100
    )
    select distinct on (c.id) c.id, d.name from chain c join ${metricDefinitions} d on d.org_id = ${workspace.orgId} and d.id = c.at
    order by c.id, c.hops desc`);
  return Object.fromEntries(rows.map((row) => [row.id, row.name]));
}

/**
 * A search condition (#201): true when a saved Expected impact (`impact`, a jsonb column or expression) names a metric
 * whose definition's current name contains `query` (case-insensitive, taken literally). The metric resolves as
 * `resolveSavedMetrics` resolves it, in SQL: a v5 reference by id, an older built-in key or typed name and unit through
 * the mapping 0038 recorded, a built-in key in its starter unit to the starter metric; a merged definition counts under
 * the one it was merged into, and archived definitions match. Pass/fail checks are never definitions. No statement of
 * its own: the caller embeds it in its query.
 */
export function savedMetricNameMatches(workspace: MetricsWorkspace, query: string, impact: SQLWrapper): SQL {
  const org = workspace.orgId;
  const starterUnit = sql`case s.key ${sql.join(
    STARTER_METRIC_KEYS.map((key) => sql`when ${key} then ${STARTER_METRICS[key].unit}`),
    sql` `,
  )} end`;
  const array = (value: SQL) => sql`case when jsonb_typeof(${value}) = 'array' then ${value} else '[]'::jsonb end`;
  return sql`exists (
    with recursive matched(id) as (
      select d.id from ${metricDefinitions} d
      where d.org_id = ${org} and d.merged_into_id is null and strpos(lower(d.name), lower(${query})) > 0
      union
      select d.id from ${metricDefinitions} d join matched m on d.merged_into_id = m.id where d.org_id = ${org}
    ), saved(key, name, unit, definition_id) as (
      select e ->> 'key', e ->> 'name', e ->> 'unit', e ->> 'definitionId'
      from jsonb_array_elements(case when ${impact} ->> 'kind' = 'measurement'
        then jsonb_build_array(${impact} -> 'primary') || ${array(sql`${impact} -> 'guardrails'`)} else '[]'::jsonb end) e
      union all
      select 'custom', e ->> 'metric', e ->> 'unit', null
      from jsonb_array_elements(case when ${impact} ->> 'kind' in ('metric', 'verification')
        then (case when ${impact} ->> 'kind' = 'metric' then jsonb_build_array(${impact}) else '[]'::jsonb end)
          || (case when jsonb_typeof(${impact} -> 'guardrail') = 'object' then jsonb_build_array(${impact} -> 'guardrail') else '[]'::jsonb end)
          || ${array(sql`${impact} -> 'additionalGuardrails'`)}
        else '[]'::jsonb end) e
    )
    select 1 from saved s join ${metricDefinitions} d on d.org_id = ${org} and d.id in (select id from matched)
    where coalesce(btrim(s.unit), '') <> '' and (
      (s.key = 'definition' and s.definition_id = d.id::text)
      or exists (select 1 from ${metricDefinitionAliases} a where a.org_id = ${org} and a.definition_id = d.id
        and a.unit = public.metric_alias_unit(s.unit)
        and (a.builtin_key = s.key or (s.key = 'custom' and a.typed_name = public.metric_alias_name(s.name))))
      or (d.starter_key = s.key and s.unit = ${starterUnit} and not exists (select 1 from ${metricDefinitionAliases} a
        where a.org_id = ${org} and a.builtin_key = s.key and a.unit = public.metric_alias_unit(s.unit)))
    )
  )`;
}
