import type { ExceptionReason } from "./request-outcome";
import { impactStateOf } from "./request-impact";
import { journeyStatus, type JourneyLabel } from "./request-journey";
import { releaseMeasurement } from "./request-release-facts";
import { iterationLabel } from "./same-problem-rules";
import type { ImpactOptions, ImpactRow, ImpactViewer, Prediction, RequestRef, ResultView } from "./impact-read-model";
import { exceptionReasonLabel, measuredResult, predictionOf } from "./impact-read-model-results";
import { visibleTo } from "./impact-read-model-entries";

/** A Request's place among the attempts at its problem (#218): its number in its group and "3rd iteration". */
export type IterationNote = { number: number; label: string };

/** How an Iteration stands: its measured result, its reason when Closed without a result, operational work, or still due. */
export type IterationOutcome =
  | { kind: "measured"; result: ResultView }
  | { kind: "closed_without_result"; reasonCode: ExceptionReason; label: string; reason: string }
  | { kind: "operational"; reason: string }
  /** `due` is null until it is Released. */
  | { kind: "still_due"; due: { dueDate: string; dueLabel: string } | null };

/** One attempt at the problem: what it predicted beside what happened. `current` marks the Request being read. */
export type IterationEntry = RequestRef &
  IterationNote & {
    current: boolean;
    journey: JourneyLabel;
    predicted: Prediction | null;
    outcome: IterationOutcome;
  };

/** "Iterations of this problem" on a Request page (#218): its Same problem group, oldest first. */
export type Iterations = { current: IterationNote; iterations: IterationEntry[] };

/**
 * Every visible Request's Same problem group, oldest first by filing time (then number), keyed by group. A group the
 * viewer sees only one Request of is no group. Numbers are worked out here, every time, and never stored.
 */
function sameProblemGroups(visible: ImpactRow[]): Map<string, ImpactRow[]> {
  const groups = new Map<string, ImpactRow[]>();
  for (const row of visible)
    if (row.sameProblemGroup) groups.set(row.sameProblemGroup, [...(groups.get(row.sameProblemGroup) ?? []), row]);
  for (const [key, members] of groups) {
    if (members.length < 2) groups.delete(key);
    else members.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.requestNumber - b.requestNumber);
  }
  return groups;
}

export function iterationNotes(visible: ImpactRow[]): Map<string, IterationNote> {
  const notes = new Map<string, IterationNote>();
  for (const members of sameProblemGroups(visible).values())
    members.forEach((row, index) => notes.set(row.id, { number: index + 1, label: iterationLabel(index + 1) }));
  return notes;
}

function iterationOutcome(row: ImpactRow, now: Date): IterationOutcome {
  if (row.outcomeClosure) return { kind: "measured", result: measuredResult(row, row.outcomeClosure) };
  if (row.exceptionClosure) {
    const { reasonCode, reason } = row.exceptionClosure;
    return { kind: "closed_without_result", reasonCode, label: exceptionReasonLabel(reasonCode), reason };
  }
  const state = impactStateOf(row);
  if (state.kind === "operational") return { kind: "operational", reason: state.reason };
  const release = row.releaseState?.release ?? null;
  const due = releaseMeasurement(release, now);
  return { kind: "still_due", due: release && due ? { dueDate: release.dueDate, dueLabel: due.label } : null };
}

/**
 * "Iterations of this problem" for one Request (#218, spec stories 153–155): its Same problem group, oldest first,
 * each with its status, prediction and result (or reason, when Closed without a result), the Request being read
 * marked with its number. Follow-ups are never iterations unless also linked as Same problem. Null for a Request in
 * no group, and for a guest, who sees no links. Nothing by person.
 */
export function buildIterations(
  viewer: ImpactViewer,
  rows: ImpactRow[],
  requestId: string,
  options: ImpactOptions,
): Iterations | null {
  if (viewer.role === "guest") return null;
  const { now } = options;
  const visible = visibleTo(viewer, rows);
  const group = visible.find((row) => row.id === requestId)?.sameProblemGroup;
  const members = group ? sameProblemGroups(visible).get(group) : undefined;
  if (!members) return null;
  const iterations = members.map((row, index): IterationEntry => {
    const state = impactStateOf(row);
    const source = row.outcomeClosure?.expected ?? (state.kind === "measured" ? state.plan : null);
    return {
      requestId: row.id,
      requestNumber: row.requestNumber,
      title: row.title,
      number: index + 1,
      label: iterationLabel(index + 1),
      current: row.id === requestId,
      journey: journeyStatus(row).label,
      predicted: source ? predictionOf(source, row.definitions) : null,
      outcome: iterationOutcome(row, now),
    };
  });
  const current = iterations.find((entry) => entry.current)!;
  return { current: { number: current.number, label: current.label }, iterations };
}
