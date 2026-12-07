import "server-only";

import { and, eq, isNull, max, ne, sql } from "drizzle-orm";

import {
  db,
  metricDefinitionAliases,
  metricDefinitionHistory,
  metricDefinitions,
  requestExpectedImpactRevisions,
  requests,
  type MetricDefinitionHistoryKind,
} from "@/db";
import { isUuid } from "@/lib/uuid";
import { definitionColumns, snapshotOf, type MetricsWorkspace } from "./metrics-library";

/**
 * Whether any Request uses the definition (or one merged into it): a prediction or older revision naming it, a closed
 * result's prediction, a metric the move into the library (0038) mapped to it, or, for a starter metric, an older plan
 * saving its built-in key in its unit. Once one does, the unit is locked.
 */
async function definitionInUse(executor: Pick<typeof db, "execute">, orgId: string, id: string): Promise<boolean> {
  const [row] = await executor.execute<{ used: boolean }>(sql`
    with recursive family(id) as (
      select ${id}::uuid
      union select d.id from ${metricDefinitions} d join family f on d.merged_into_id = f.id where d.org_id = ${orgId}
    ), ids as (select array_agg(id::text) as ids from family)
    select exists (select 1 from ${metricDefinitionAliases} a where a.org_id = ${orgId} and a.definition_id in (select id from family))
      or exists (select 1 from ${requests} r, ids where r.org_id = ${orgId}
        and (public.prediction_definition_ids(r.expected_impact) && ids.ids or public.prediction_definition_ids(r.outcome_closure -> 'expected') && ids.ids))
      or exists (select 1 from ${requestExpectedImpactRevisions} h, ids where h.org_id = ${orgId} and public.prediction_definition_ids(h.expected_impact) && ids.ids)
      or exists (select 1 from ${metricDefinitions} s join ${requests} r on r.org_id = s.org_id
        where s.org_id = ${orgId} and s.id in (select id from family) and s.starter_key is not null
          and r.expected_impact ->> 'kind' = 'measurement' and r.expected_impact ->> 'version' in ('2', '3', '4')
          and jsonb_path_exists(r.expected_impact, '$.** ? (@.key == $k && @.unit == $u)', jsonb_build_object('k', s.starter_key, 'u', s.unit)))
      as used`);
  return Boolean(row?.used);
}

/** Whether a definition's unit is locked because a Request uses it (#198). The Metrics page says so beside the unit. */
export async function metricDefinitionUnitLocked(workspace: MetricsWorkspace, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  return definitionInUse(db, workspace.orgId, id);
}

type LibraryTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Snapshot = ReturnType<typeof snapshotOf>;
/** What both sides of a merge record beside their snapshot (#202): which was kept and which merged away, by name at the time. */
export type MetricMergeRecord = { keptId: string; keptName: string; mergedId: string; mergedName: string };

/**
 * Keeps one change in a definition's history: the next revision for that definition, in the caller's
 * transaction, so the change and its record are saved together or not at all.
 */
async function recordHistory(
  tx: LibraryTx,
  entry: {
    orgId: string;
    definitionId: string;
    kind: MetricDefinitionHistoryKind;
    before: Snapshot | null;
    after: Snapshot & { merge?: MetricMergeRecord };
    authorId: string;
  },
) {
  const [latest] = await tx
    .select({ revision: max(metricDefinitionHistory.revision) })
    .from(metricDefinitionHistory)
    .where(
      and(eq(metricDefinitionHistory.orgId, entry.orgId), eq(metricDefinitionHistory.definitionId, entry.definitionId)),
    );
  await tx.insert(metricDefinitionHistory).values({ ...entry, revision: Number(latest?.revision ?? 0) + 1 });
}

/** A change the library refuses, with the sentence to show the person. Nothing was saved. */
export type MetricsLibraryRefusal = {
  error: string /** The field the refusal is about, when there is one. */;
  field?: "name" | "unit" | "howCounted";
};

class Refused extends Error {
  constructor(
    message: string,
    readonly field?: "name" | "unit" | "howCounted",
  ) {
    super(message);
  }
}

const nameTaken = (name: string) =>
  new Refused(`A metric called “${name}” already exists. Use that one, or choose another name.`, "name");

/** An active definition (not archived, not merged away) with this name, ignoring case; optionally not `except`. */
async function activeNamed(tx: LibraryTx, orgId: string, name: string, except?: string) {
  const [row] = await tx
    .select({ id: metricDefinitions.id, name: metricDefinitions.name })
    .from(metricDefinitions)
    .where(
      and(
        eq(metricDefinitions.orgId, orgId),
        isNull(metricDefinitions.archivedAt),
        isNull(metricDefinitions.mergedIntoId),
        sql`lower(${metricDefinitions.name}) = lower(${name})`,
        except ? ne(metricDefinitions.id, except) : undefined,
      ),
    )
    .limit(1);
  return row;
}

/** Postgres refused a second active definition with the same name (two saves at once). */
function isActiveNameClash(error: unknown) {
  for (let cause = error; cause && typeof cause === "object"; cause = (cause as { cause?: unknown }).cause) {
    if ((cause as { constraint_name?: string }).constraint_name === "metric_definitions_active_name_unique")
      return true;
  }
  return false;
}

/** Runs one library change in a transaction; a refusal anywhere in it saves nothing and comes back as `{ error }`. */
async function change<T>(name: string | null, work: (tx: LibraryTx) => Promise<T>): Promise<T | MetricsLibraryRefusal> {
  try {
    return await db.transaction(work);
  } catch (error) {
    const refused = error instanceof Refused ? error : name && isActiveNameClash(error) ? nameTaken(name) : null;
    if (refused) return refused.field ? { error: refused.message, field: refused.field } : { error: refused.message };
    throw error;
  }
}

const NOT_HERE = "That metric isn’t in this workspace.";

/** The definition, locked for the rest of the transaction; refuses an id that isn't one of this workspace's. */
async function lockedDefinition(tx: LibraryTx, orgId: string, id: string) {
  if (!isUuid(id)) throw new Refused(NOT_HERE);
  const [row] = await tx
    .select(definitionColumns)
    .from(metricDefinitions)
    .where(and(eq(metricDefinitions.orgId, orgId), eq(metricDefinitions.id, id)))
    .for("update");
  if (!row) throw new Refused(NOT_HERE);
  return row;
}

export {
  activeNamed,
  change,
  definitionInUse,
  isActiveNameClash,
  lockedDefinition,
  nameTaken,
  NOT_HERE,
  recordHistory,
  Refused,
  type Snapshot,
};
