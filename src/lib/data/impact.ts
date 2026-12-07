import "server-only";

import { seeable } from "@/lib/request-access";
import { and, eq, inArray, type SQL } from "drizzle-orm";

import { db, profiles, projects, quarterNotes, requests, sameProblemMembers } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { quarterOf, quartersOf, type ImpactPeriod, type Quarter } from "@/lib/impact-period";
import {
  buildImpactDashboard,
  buildTeammateWork,
  teammateIdsOf,
  type ImpactDashboard,
  type ImpactDefinition,
  type ImpactViewer,
  type ImpactOptions,
  type ImpactRow,
  type MyWorkEntry,
  type QuarterNote,
  type Teammate,
} from "@/lib/impact-read-model";
import { buildDefinitionUses, type DefinitionUses } from "@/lib/impact-read-model-definition-uses";
import { buildIterations, type Iterations } from "@/lib/impact-read-model-iterations";
import { resolveSavedMetrics, type ResolvedSavedMetric } from "@/lib/metrics-library-resolve";
import { FORMER_MEMBER } from "@/lib/request-journey";

// Loads the Requests the viewer may see (every Request in the workspace, or only the guest's own) and hands
// them to the impact read model. Identity and workspace come from the guard's session-derived `auth`, never
// from the client. Visibility is applied twice: here in SQL (seeable) and again in the read model.

/** The viewer the read model sees, from the guard's session-derived auth. One place builds it. */
function viewerOf(auth: MemberAuth): ImpactViewer {
  return { userId: auth.userId, orgId: auth.orgId, role: auth.role };
}

/** One visible Request snapshot supplies the dashboard, people and optional teammate list. */
export async function loadImpactPage(
  auth: MemberAuth,
  options: Omit<ImpactOptions, "now"> & { now?: Date; personId?: string } = {},
): Promise<{
  dashboard: ImpactDashboard;
  teammates: Teammate[];
  person: { id: string; name: string; entries: MyWorkEntry[] } | null;
}> {
  const now = options.now ?? new Date();
  const period = options.period ?? quarterOf(now);
  const [rows, notes] = await Promise.all([loadImpactRows(auth), loadQuarterNotes(auth, period)]);
  const sharedOptions = { ...options, now, period, quarterNotes: notes };
  const viewer = viewerOf(auth);
  const dashboard = buildImpactDashboard(viewer, rows, sharedOptions);
  const ids = teammateIdsOf(viewer, rows) ?? [];
  const names =
    ids.length > 0
      ? await db
          .select({ id: profiles.id, fullName: profiles.fullName })
          .from(profiles)
          .where(inArray(profiles.id, ids))
      : [];
  const byId = new Map(names.map((person) => [person.id, person.fullName]));
  const teammates = ids
    .map((id) => ({ id, name: byId.get(id) ?? FORMER_MEMBER }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // URL identity is untrusted. Only people on this viewer's visible Request list are selectable.
  const chosen = teammates.find((person) => person.id === options.personId);
  const entries = chosen ? buildTeammateWork(viewer, rows, chosen.id, sharedOptions) : null;
  return { dashboard, teammates, person: chosen && entries ? { ...chosen, entries } : null };
}

/**
 * The Quarter notes a period's report ends with (#209), each with its last editor's name. None for a guest, who gets
 * no Outcome report, and none for a month.
 */
async function loadQuarterNotes(auth: MemberAuth, period: ImpactPeriod): Promise<QuarterNote[]> {
  if (auth.role === "guest" || quartersOf(period).length === 0) return [];
  const notes = await db
    .select({
      year: quarterNotes.year,
      quarter: quarterNotes.quarter,
      text: quarterNotes.body,
      editorName: profiles.fullName,
      editedAt: quarterNotes.editedAt,
    })
    .from(quarterNotes)
    .leftJoin(profiles, eq(profiles.id, quarterNotes.editedBy))
    .where(and(eq(quarterNotes.orgId, auth.orgId), eq(quarterNotes.year, period.year)));
  return notes.map((note) => ({
    ...note,
    quarter: note.quarter as Quarter,
    editorName: note.editorName || FORMER_MEMBER,
    editedAt: note.editedAt.toISOString(),
  }));
}

/** The rows the read model is given. `where` narrows them further (one Same problem group, #218); visibility always applies. */
export async function loadImpactRows(auth: MemberAuth, where?: SQL): Promise<ImpactRow[]> {
  const rows = await db
    .select({
      id: requests.id,
      orgId: requests.orgId,
      requestNumber: requests.requestNumber,
      title: requests.title,
      description: requests.description,
      reframedProblem: requests.reframedProblem,
      createdBy: requests.createdBy,
      takenOnBy: requests.takenOnBy,
      assignedTo: requests.assignedTo,
      projectId: requests.projectId,
      projectName: projects.name,
      status: requests.status,
      releaseState: requests.releaseState,
      outcomeClosure: requests.outcomeClosure,
      exceptionClosure: requests.exceptionClosure,
      closureCorrections: requests.closureCorrections,
      expectedImpact: requests.expectedImpact,
      noMeasurableImpactReason: requests.noMeasurableImpactReason,
      followUpOf: requests.followUpOf,
      createdAt: requests.createdAt,
      sameProblemGroup: sameProblemMembers.groupId,
    })
    .from(requests)
    .leftJoin(projects, and(eq(requests.projectId, projects.id), eq(projects.orgId, auth.orgId)))
    .leftJoin(
      sameProblemMembers,
      and(eq(sameProblemMembers.requestId, requests.id), eq(sameProblemMembers.orgId, auth.orgId)),
    )
    .where(where ? and(seeable(auth), where) : seeable(auth));

  // #201: totals and names follow the Metric definitions each Request's metrics resolve to now, through the Metrics
  // library. A closed result is judged against its frozen expectation; anything else against its Expected impact.
  const resolved = await resolveSavedMetrics(
    { orgId: auth.orgId },
    rows.map((row) => row.outcomeClosure?.expected ?? row.expectedImpact),
  );
  return rows.map(({ description, reframedProblem, ...row }, index) => ({
    ...row,
    problem: reframedProblem ?? description,
    projectName: row.projectName ?? null,
    definitions: definitionsOf(resolved[index]),
  }));
}

function definitionsOf(metrics: ResolvedSavedMetric[]): ImpactDefinition[] {
  return metrics.flatMap(({ position, definition }) =>
    definition ? [{ position, id: definition.id, name: definition.name, unit: definition.unit }] : [],
  );
}

/**
 * Every Request the viewer may see that used one Metric definition (#203), for its page in the Metrics library.
 * Null for a guest. The same rows and rules as the Impact page, so visibility and results never differ.
 */
export async function loadDefinitionUses(
  auth: MemberAuth,
  definitionId: string,
  options: ImpactOptions,
): Promise<DefinitionUses | null> {
  if (auth.role === "guest") return null;
  return buildDefinitionUses(viewerOf(auth), await loadImpactRows(auth), definitionId, options);
}

/**
 * "Iterations of this problem" for one Request (#218): only its Same problem group's rows are read, with the same
 * rows and rules as the Impact page. Null for a guest (who sees no links) and for a Request in no group.
 */
export async function loadIterations(
  auth: MemberAuth,
  requestId: string,
  groupId: string | null,
  options: ImpactOptions,
): Promise<Iterations | null> {
  if (auth.role === "guest" || !groupId) return null;
  const rows = await loadImpactRows(auth, eq(sameProblemMembers.groupId, groupId));
  return buildIterations(viewerOf(auth), rows, requestId, options);
}
