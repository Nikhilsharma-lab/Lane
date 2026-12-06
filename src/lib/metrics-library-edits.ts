import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { metricDefinitions } from "@/db";
import { metricUnitName, type MetricChoice, type MetricUnit } from "@/lib/metric-definition-rules";
import type { MetricDefinitionInput } from "@/lib/metric-definition-schema";
import { isUuid } from "@/lib/uuid";
import {
  choiceOf,
  definitionColumns,
  isActive,
  snapshotOf,
  workspaceDefinitions,
  type DefinitionRow,
  type MetricsWorkspace,
} from "./metrics-library";
import {
  activeNamed,
  change,
  definitionInUse,
  isActiveNameClash,
  lockedDefinition,
  nameTaken,
  NOT_HERE,
  recordHistory,
  Refused,
  type MetricMergeRecord,
  type MetricsLibraryRefusal,
  type Snapshot,
} from "./metrics-library-changes";

/** Adds a definition to the workspace's library, recorded as created by `authorId`. */
export async function addMetricDefinition(
  workspace: MetricsWorkspace,
  authorId: string,
  input: MetricDefinitionInput,
): Promise<{ id: string } | MetricsLibraryRefusal> {
  return change(input.name, async (tx) => {
    const taken = await activeNamed(tx, workspace.orgId, input.name);
    if (taken) throw nameTaken(taken.name);
    const [added] = await tx
      .insert(metricDefinitions)
      .values({ orgId: workspace.orgId, createdBy: authorId, ...input })
      .returning(definitionColumns);
    await recordHistory(tx, {
      orgId: workspace.orgId,
      definitionId: added.id,
      kind: "created",
      before: null,
      after: snapshotOf(added),
      authorId,
    });
    return { id: added.id };
  });
}

/**
 * The active definition with this name, ignoring case and extra spaces, as the picker offers it. Reads through the
 * workspace's definitions, so a starter metric the library hasn't been filled with yet still counts.
 */
async function activeChoiceNamed(orgId: string, name: string): Promise<MetricChoice | null> {
  const plain = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const row = (await workspaceDefinitions(orgId)).find(
    (definition) => isActive(definition) && plain(definition.name) === plain(name),
  );
  return row ? choiceOf(row) : null;
}

/**
 * Adds a definition from the prediction form (#199): a name, unit and generated definition, recorded in history like any other
 * add. If an active definition already has that name (ignoring case and extra spaces), nothing is added and that
 * one comes back as `existing`, to be offered instead.
 */
export async function addOrOfferMetricDefinition(
  workspace: MetricsWorkspace,
  authorId: string,
  input: { name: string; unit: MetricUnit; howCounted?: string | null },
): Promise<{ metric: MetricChoice; existing: boolean }> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const offered = await activeChoiceNamed(workspace.orgId, name);
  if (offered) return { metric: offered, existing: true };
  const added = await addMetricDefinition(workspace, authorId, {
    name,
    unit: input.unit,
    link: null,
    howCounted: input.howCounted ?? null,
  });
  if ("id" in added)
    return {
      metric: {
        id: added.id,
        name,
        unit: input.unit,
        link: null,
        howCounted: input.howCounted ?? null,
        archived: false,
      },
      existing: false,
    };
  // Someone added the same name a moment ago.
  const raced = await activeChoiceNamed(workspace.orgId, name);
  if (raced) return { metric: raced, existing: true };
  throw new Error(added.error);
}

/** Why a definition's unit can't change (#198). */
export const UNIT_LOCKED =
  "The unit can’t change because a Request uses this metric. A metric in another unit needs a new definition.";
const MERGED = "This metric was merged into another one, so it can’t be changed.";
/** #318: a saved definition is read-only; a metric without one can be given one once. */
export const DEFINITION_KEPT =
  "This metric’s definition is saved and can’t change. To measure something different, create a new metric.";

const sameSnapshot = (a: Snapshot, b: Snapshot) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Changes a definition's name, unit, link and how-it's-counted line, recorded with the before and after.
 * A change that changes nothing records nothing. The unit is locked once any Request uses the definition (#198).
 */
export async function editMetricDefinition(
  workspace: MetricsWorkspace,
  authorId: string,
  id: string,
  input: MetricDefinitionInput,
): Promise<{ changed: boolean } | MetricsLibraryRefusal> {
  return change(input.name, async (tx) => {
    const current = await lockedDefinition(tx, workspace.orgId, id);
    if (current.mergedIntoId) throw new Refused(MERGED);
    if (current.howCounted !== null && input.howCounted !== current.howCounted)
      throw new Refused(DEFINITION_KEPT, "howCounted");
    const before = snapshotOf(current);
    if (sameSnapshot(before, snapshotOf({ ...current, ...input }))) return { changed: false };
    if (input.unit !== current.unit && (await definitionInUse(tx, workspace.orgId, id)))
      throw new Refused(UNIT_LOCKED, "unit");
    if (!current.archivedAt) {
      const taken = await activeNamed(tx, workspace.orgId, input.name, id);
      if (taken) throw nameTaken(taken.name);
    }
    const [edited] = await tx
      .update(metricDefinitions)
      .set(input)
      .where(and(eq(metricDefinitions.orgId, workspace.orgId), eq(metricDefinitions.id, id)))
      .returning(definitionColumns);
    await recordHistory(tx, {
      orgId: workspace.orgId,
      definitionId: id,
      kind: "edited",
      before,
      after: snapshotOf(edited),
      authorId,
    });
    return { changed: true };
  });
}

/**
 * Archives a definition: it stops being offered for new predictions, and stays on every Request that
 * already uses it (and still adds up there). Archiving an archived definition changes nothing.
 */
export async function archiveMetricDefinition(
  workspace: MetricsWorkspace,
  authorId: string,
  id: string,
): Promise<{ changed: boolean } | MetricsLibraryRefusal> {
  return change(null, async (tx) => {
    const current = await lockedDefinition(tx, workspace.orgId, id);
    if (current.mergedIntoId) throw new Refused(MERGED);
    if (current.archivedAt) return { changed: false };
    const [archived] = await tx
      .update(metricDefinitions)
      .set({ archivedAt: sql`now()` })
      .where(and(eq(metricDefinitions.orgId, workspace.orgId), eq(metricDefinitions.id, id)))
      .returning(definitionColumns);
    await recordHistory(tx, {
      orgId: workspace.orgId,
      definitionId: id,
      kind: "archived",
      before: snapshotOf(current),
      after: snapshotOf(archived),
      authorId,
    });
    return { changed: true };
  });
}

/**
 * Merges one definition into another with the same unit (#202), for cleaning up duplicates. The kept definition is
 * unchanged; the merged one is marked "merged into" it, so it leaves the picker and the main list, and every Request
 * that used it counts under the kept one from now on (resolving a saved metric follows the link; no Request is
 * rewritten). Both histories record the merge. There is no unmerge: a merged-away definition can't be merged again
 * or kept. An archived definition can be merged away, or kept.
 */
export async function mergeMetricDefinitions(
  workspace: MetricsWorkspace,
  authorId: string,
  ids: { keptId: string; mergedId: string },
): Promise<{ changed: true } | MetricsLibraryRefusal> {
  return change(null, async (tx) => {
    if (!isUuid(ids.keptId) || !isUuid(ids.mergedId)) throw new Refused(NOT_HERE);
    if (ids.keptId.toLowerCase() === ids.mergedId.toLowerCase())
      throw new Refused("Choose two different metrics to merge.");
    // Lock both in a fixed order, so two merges of the same pair at once can't deadlock.
    const locked = new Map<string, DefinitionRow>();
    for (const id of [ids.keptId, ids.mergedId].sort()) locked.set(id, await lockedDefinition(tx, workspace.orgId, id));
    const kept = locked.get(ids.keptId)!,
      merged = locked.get(ids.mergedId)!;
    for (const row of [merged, kept])
      if (row.mergedIntoId)
        throw new Refused(`“${row.name}” was already merged into another metric. Merges can’t be undone.`);
    if (kept.unit !== merged.unit) {
      const unit = (row: DefinitionRow) => metricUnitName(row.unit).toLowerCase();
      throw new Refused(
        `“${merged.name}” is counted in ${unit(merged)} and “${kept.name}” in ${unit(kept)}. Only metrics with the same unit can be merged.`,
      );
    }
    const merge: MetricMergeRecord = {
      keptId: kept.id,
      keptName: kept.name,
      mergedId: merged.id,
      mergedName: merged.name,
    };
    const [away] = await tx
      .update(metricDefinitions)
      .set({ mergedIntoId: kept.id })
      .where(and(eq(metricDefinitions.orgId, workspace.orgId), eq(metricDefinitions.id, merged.id)))
      .returning(definitionColumns);
    await recordHistory(tx, {
      orgId: workspace.orgId,
      definitionId: merged.id,
      kind: "merged_away",
      before: snapshotOf(merged),
      after: { ...snapshotOf(away), merge },
      authorId,
    });
    await recordHistory(tx, {
      orgId: workspace.orgId,
      definitionId: kept.id,
      kind: "merged_into",
      before: snapshotOf(kept),
      after: { ...snapshotOf(kept), merge },
      authorId,
    });
    return { changed: true as const };
  });
}

/** Restores an archived definition, unless an active definition has taken its name since. */
export async function restoreMetricDefinition(
  workspace: MetricsWorkspace,
  authorId: string,
  id: string,
): Promise<{ changed: boolean } | MetricsLibraryRefusal> {
  return change(null, async (tx) => {
    const current = await lockedDefinition(tx, workspace.orgId, id);
    if (current.mergedIntoId) throw new Refused(MERGED);
    if (!current.archivedAt) return { changed: false };
    const clash = (name: string) =>
      new Refused(`An active metric is already called “${name}”. Rename this one or that one first.`);
    const taken = await activeNamed(tx, workspace.orgId, current.name, id);
    if (taken) throw clash(taken.name);
    try {
      const [restored] = await tx
        .update(metricDefinitions)
        .set({ archivedAt: null })
        .where(and(eq(metricDefinitions.orgId, workspace.orgId), eq(metricDefinitions.id, id)))
        .returning(definitionColumns);
      await recordHistory(tx, {
        orgId: workspace.orgId,
        definitionId: id,
        kind: "restored",
        before: snapshotOf(current),
        after: snapshotOf(restored),
        authorId,
      });
    } catch (error) {
      if (isActiveNameClash(error)) throw clash(current.name);
      throw error;
    }
    return { changed: true };
  });
}
