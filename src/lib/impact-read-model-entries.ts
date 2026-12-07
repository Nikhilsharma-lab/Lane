import { impactStateOf } from "./request-impact";
import { journeyStatus } from "./request-journey";
import { releaseMeasurement } from "./request-release-facts";
import type { DueItem, ImpactRow, ImpactViewer, LearnedLine, RequestEntry, RequestRef } from "./impact-read-model";
import type { DefinitionUseGroup } from "./impact-read-model-definition-uses";
import { correctionsOf, exceptionReasonLabel, measuredResult, predictionOf } from "./impact-read-model-results";

export const NO_PROJECT = "No Project";

/** The release date a Request's result belongs to: the measured closure's, else the current release's. */
function releaseDateOf(row: ImpactRow): string | null {
  return (
    row.outcomeClosure?.release.exposureDate ??
    row.releaseState?.release?.exposureDate ??
    row.exceptionClosure?.release?.exposureDate ??
    null
  );
}

function dueItemOf(row: ImpactRow, now: Date): DueItem | null {
  const release = row.releaseState?.release;
  if (!release || row.outcomeClosure || row.exceptionClosure || journeyStatus(row).status !== "measuring") return null;
  const state = impactStateOf(row);
  const predicted = state.kind === "measured" ? predictionOf(state.plan, row.definitions) : null;
  if (!predicted) return null;
  return {
    requestId: row.id,
    requestNumber: row.requestNumber,
    title: row.title,
    projectName: row.projectName,
    metric: predicted.metric,
    predicted,
    dueDate: release.dueDate,
    dueLabel: releaseMeasurement(release, now)!.label,
  };
}

/** One Request's entry. `visible` is the viewer's Requests, so a follow-up the viewer cannot see is never listed. */
function entryOf(row: ImpactRow, now: Date, visible: ImpactRow[]): RequestEntry {
  const measured = row.outcomeClosure ? measuredResult(row, row.outcomeClosure) : null;
  const state = impactStateOf(row);
  const source = row.outcomeClosure?.expected ?? (state.kind === "measured" ? state.plan : null);
  return {
    requestId: row.id,
    requestNumber: row.requestNumber,
    title: row.title,
    projectId: row.projectId,
    projectName: row.projectName,
    journey: journeyStatus(row).label,
    operationalReason: state.kind === "operational" ? state.reason : null,
    predicted: source ? predictionOf(source, row.definitions) : null,
    result: measured,
    stillDue: dueItemOf(row, now),
    closedWithoutResult: row.exceptionClosure
      ? {
          reasonCode: row.exceptionClosure.reasonCode,
          label: exceptionReasonLabel(row.exceptionClosure.reasonCode),
          reason: row.exceptionClosure.reason,
        }
      : null,
    corrections: correctionsOf(row),
    releaseDate: releaseDateOf(row),
    followUpOf: row.followUpOf,
    followUps: followUpsOf(row, visible),
  };
}

function followUpsOf(row: ImpactRow, visible: ImpactRow[]): RequestRef[] {
  return byRequestNumber(
    visible
      .filter((other) => other.followUpOf === row.id)
      .map(({ id, requestNumber, title }) => ({ requestId: id, requestNumber, title })),
  );
}

function visibleTo(viewer: ImpactViewer, rows: ImpactRow[]): ImpactRow[] {
  return rows.filter(
    (row) => row.orgId === viewer.orgId && (viewer.role !== "guest" || row.createdBy === viewer.userId),
  );
}

function byRequestNumber<T extends { requestNumber: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.requestNumber - b.requestNumber);
}

function byProjectGroups<Use extends RequestRef>(items: { row: ImpactRow; use: Use }[]): DefinitionUseGroup<Use>[] {
  const groups = new Map<string, { row: ImpactRow; use: Use }[]>();
  for (const item of items)
    groups.set(item.row.projectId ?? "", [...(groups.get(item.row.projectId ?? "") ?? []), item]);
  return [...groups.values()]
    .map((group) => ({
      projectId: group[0].row.projectId,
      name: group[0].row.projectName ?? NO_PROJECT,
      uses: byRequestNumber(group.map((item) => item.use)),
    }))
    .sort((a, b) =>
      (a.projectId === null) !== (b.projectId === null)
        ? a.projectId === null
          ? 1
          : -1
        : a.name.localeCompare(b.name),
    );
}

function learnedOf(row: ImpactRow): LearnedLine | null {
  const latest = row.closureCorrections
    .filter((correction) => correction.field === "learned")
    .sort((a, b) => a.revision - b.revision)
    .at(-1);
  if (latest) return { text: latest.correction, corrected: true };
  const original = row.outcomeClosure?.learned ?? row.exceptionClosure?.learned;
  return original ? { text: original, corrected: false } : null;
}

export { releaseDateOf, entryOf, followUpsOf, visibleTo, byRequestNumber, byProjectGroups, learnedOf };
