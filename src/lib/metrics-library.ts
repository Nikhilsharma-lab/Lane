import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { db, metricDefinitionHistory, metricDefinitions, profiles, type MetricDefinitionHistoryKind } from "@/db";
import {
  STARTER_METRIC_KEYS,
  type MetricChoice,
  type MetricUnit,
  type StarterMetricKey,
} from "@/lib/metric-definition-rules";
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
  /** Null for a starter metric, which Lane added. */
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type MetricDefinitionHistoryEntry = {
  revision: number;
  kind: MetricDefinitionHistoryKind;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  /** Null only for a creation Lane made: a starter metric, or a metric moved in from saved Requests (0038). */
  authorId: string | null;
  /** The author's profile name; null for a starter metric's creation (or a profile without a name). */
  authorName: string | null;
  createdAt: Date;
};

export type MetricsWorkspace = WorkspaceScope;

const STARTER_METRICS: Record<StarterMetricKey, { name: string; unit: MetricUnit; howCounted: string }> = {
  conversion: {
    name: "Conversion rate",
    unit: "percent",
    howCounted: "Share of people who start the step and finish it, within the measurement window.",
  },
  adoption: {
    name: "Feature adoption rate",
    unit: "percent",
    howCounted: "Share of active users who use the feature at least once within the measurement window.",
  },
  error: {
    name: "User error rate",
    unit: "percent",
    howCounted: "Share of people who hit an error while doing the task, within the measurement window.",
  },
  support: {
    name: "Support contact rate",
    unit: "percent",
    howCounted: "Share of users who contact support about this area, within the measurement window.",
  },
  csat: {
    name: "Customer satisfaction",
    unit: "percent",
    howCounted: "Share of survey responses that rate their experience as satisfied.",
  },
  duration: {
    name: "Median time to convert",
    unit: "seconds",
    howCounted: "Median time from starting the step to finishing it.",
  },
  events: {
    name: "Action count",
    unit: "count",
    howCounted: "Number of times people take the action within the measurement window.",
  },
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
 * Adds whichever starter metrics the workspace has never had. Safe to run more than once and at once:
 * the database keeps one row per starter per workspace, and a renamed or archived starter still counts.
 */
async function fillStarterMetrics(orgId: string, missing: StarterMetricKey[]) {
  await db.transaction(async (tx) => {
    const added = await tx
      .insert(metricDefinitions)
      .values(missing.map((key) => ({ orgId, starterKey: key, createdBy: null, ...STARTER_METRICS[key] })))
      .onConflictDoNothing()
      .returning(definitionColumns);
    if (!added.length) return;
    await tx.insert(metricDefinitionHistory).values(
      added.map((definition) => ({
        orgId,
        definitionId: definition.id,
        revision: 1,
        kind: "created" as const,
        before: null,
        after: snapshotOf(definition),
        authorId: null,
      })),
    );
  });
}

/**
 * A workspace's Metric definitions, by name. Active ones only (not archived, not merged away), unless
 * `includeArchived` asks for every definition. Fills the starter metrics the first time it is read.
 */
export async function listMetricDefinitions(
  workspace: MetricsWorkspace,
  options: { includeArchived?: boolean } = {},
): Promise<MetricDefinition[]> {
  const rows = await workspaceDefinitions(workspace.orgId);
  return rows.filter((row) => options.includeArchived || (!row.archivedAt && !row.mergedIntoId)).map(definitionOf);
}

/** Every definition of the workspace, merged and archived ones included, after filling any missing starter metrics. */
async function workspaceDefinitions(orgId: string) {
  const rows = await allDefinitions(orgId);
  const present = new Set(rows.map((row) => row.starterKey).filter(Boolean));
  const missing = STARTER_METRIC_KEYS.filter((key) => !present.has(key));
  if (!missing.length) return rows;
  await fillStarterMetrics(orgId, missing);
  return allDefinitions(orgId);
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
  choiceOf,
  definitionColumns,
  definitionOf,
  isActive,
  snapshotOf,
  STARTER_METRICS,
  workspaceDefinitions,
  type DefinitionRow,
};
