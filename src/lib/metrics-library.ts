import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { db, metricDefinitionHistory, metricDefinitions, profiles, type MetricDefinitionHistoryKind } from "@/db";
import type { MetricChoice, MetricUnit, StarterMetricKey } from "@/lib/metric-definition-rules";
import type { WorkspaceScope } from "@/lib/auth-guard";
import { isUuid } from "@/lib/uuid";

/**
 * The Metrics library (#195 item 1, #196). The only module that reads or writes Metric definitions and
 * their history: the Metrics page, the prediction picker, the Impact read model and search all go
 * through it (src/lib/metrics-library-boundary.test.ts holds every other file to that).
 *
 * Access is the caller's job: pages and actions check the person's role through the shared guards first
 * and pass only the workspace they were rendered for.
 */

export type MetricDefinition = {
  id: string;
  name: string;
  unit: MetricUnit;
  link: string | null;
  howCounted: string | null;
  archivedAt: Date | null;
  mergedIntoId: string | null;
  /** Null for a starter metric, which Lane added before #530. */
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type MetricDefinitionHistoryEntry = {
  revision: number;
  kind: MetricDefinitionHistoryKind;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  /**
   * Null only for a change Lane made: a starter metric's creation, a metric moved in from saved Requests (0038), or an
   * unused starter metric Lane archived when starters were retired (#530).
   */
  authorId: string | null;
  /** The author's profile name; null when Lane made the change (or for a profile without a name). */
  authorName: string | null;
  createdAt: Date;
};

export type MetricsWorkspace = WorkspaceScope;

/**
 * The unit each built-in key of an older measurement plan (v2–v4) was saved in, so such a plan still resolves to its
 * workspace's starter metric (the row with that `starter_key`). Read only: Lane no longer adds starter metrics, and a
 * new workspace's library starts empty (#494, #530).
 */
const STARTER_UNITS: Record<StarterMetricKey, MetricUnit> = {
  conversion: "percent",
  adoption: "percent",
  error: "percent",
  support: "percent",
  csat: "percent",
  duration: "seconds",
  events: "count",
};

const definitionColumns = {
  id: metricDefinitions.id,
  name: metricDefinitions.name,
  unit: metricDefinitions.unit,
  link: metricDefinitions.link,
  howCounted: metricDefinitions.howCounted,
  archivedAt: metricDefinitions.archivedAt,
  mergedIntoId: metricDefinitions.mergedIntoId,
  starterKey: metricDefinitions.starterKey,
  createdBy: metricDefinitions.createdBy,
  createdAt: metricDefinitions.createdAt,
  updatedAt: metricDefinitions.updatedAt,
};

/** What history keeps of a definition, before and after a change. */
function snapshotOf(
  definition: Pick<MetricDefinition, "name" | "unit" | "link" | "howCounted" | "archivedAt" | "mergedIntoId">,
) {
  return {
    name: definition.name,
    unit: definition.unit,
    link: definition.link,
    howCounted: definition.howCounted,
    archivedAt: definition.archivedAt?.toISOString() ?? null,
    mergedIntoId: definition.mergedIntoId,
  };
}

function allDefinitions(orgId: string) {
  return db
    .select(definitionColumns)
    .from(metricDefinitions)
    .where(eq(metricDefinitions.orgId, orgId))
    .orderBy(asc(sql`lower(${metricDefinitions.name})`), asc(metricDefinitions.id));
}

/**
 * A workspace's Metric definitions, by name. Active ones only (not archived, not merged away), unless
 * `includeArchived` asks for every definition. Reading adds nothing: a new workspace's library is empty (#530).
 */
export async function listMetricDefinitions(
  workspace: MetricsWorkspace,
  options: { includeArchived?: boolean } = {},
): Promise<MetricDefinition[]> {
  const rows = await allDefinitions(workspace.orgId);
  return rows.filter((row) => options.includeArchived || (!row.archivedAt && !row.mergedIntoId)).map(definitionOf);
}

function definitionOf(row: Awaited<ReturnType<typeof allDefinitions>>[number]): MetricDefinition {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    link: row.link,
    howCounted: row.howCounted,
    archivedAt: row.archivedAt,
    mergedIntoId: row.mergedIntoId,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type DefinitionRow = Awaited<ReturnType<typeof allDefinitions>>[number];

const isActive = (row: Pick<DefinitionRow, "archivedAt" | "mergedIntoId">) => !row.archivedAt && !row.mergedIntoId;
const choiceOf = (
  row: Pick<DefinitionRow, "id" | "name" | "unit" | "link" | "howCounted" | "archivedAt" | "mergedIntoId">,
): MetricChoice => ({
  id: row.id,
  name: row.name,
  unit: row.unit,
  link: row.link,
  howCounted: row.howCounted,
  archived: !isActive(row),
});

/** One of the workspace's definitions, archived and merged ones included; null for any other id. */
export async function readMetricDefinition(
  workspace: MetricsWorkspace,
  definitionId: string,
): Promise<MetricDefinition | null> {
  if (!isUuid(definitionId)) return null;
  const [row] = await db
    .select(definitionColumns)
    .from(metricDefinitions)
    .where(and(eq(metricDefinitions.orgId, workspace.orgId), eq(metricDefinitions.id, definitionId)));
  return row ? definitionOf(row) : null;
}

/** A definition's history, oldest first, with each author's profile name. Empty for an id that isn't one of this workspace's definitions. */
export async function readMetricDefinitionHistory(
  workspace: MetricsWorkspace,
  definitionId: string,
): Promise<MetricDefinitionHistoryEntry[]> {
  if (!isUuid(definitionId)) return [];
  return db
    .select({
      revision: metricDefinitionHistory.revision,
      kind: metricDefinitionHistory.kind,
      before: metricDefinitionHistory.before,
      after: metricDefinitionHistory.after,
      authorId: metricDefinitionHistory.authorId,
      authorName: profiles.fullName,
      createdAt: metricDefinitionHistory.createdAt,
    })
    .from(metricDefinitionHistory)
    .leftJoin(profiles, eq(profiles.id, metricDefinitionHistory.authorId))
    .where(
      and(eq(metricDefinitionHistory.orgId, workspace.orgId), eq(metricDefinitionHistory.definitionId, definitionId)),
    )
    .orderBy(asc(metricDefinitionHistory.revision));
}

export {
  allDefinitions,
  choiceOf,
  definitionColumns,
  definitionOf,
  isActive,
  snapshotOf,
  STARTER_UNITS,
  type DefinitionRow,
};
