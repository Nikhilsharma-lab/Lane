import { plannedDay } from "./dates";
import {
  agreedResult,
  EXCEPTION_REASON_OPTIONS,
  guardrailHeld,
  type ClosureCorrection,
  type OutcomeClosure,
} from "./request-outcome";
import { measurementAudienceLabel } from "./measurement-audience";
import { measurementPlatformLabel, measurementUnitLabel } from "./request-measurement";
import type { ExpectedImpact } from "./request-impact";
import { valueBeforeReleaseFor } from "./request-release-facts";
import type { ReleaseFact } from "./request-release";
import { DAY_MS } from "./utc-day";
import type {
  BaselineSource,
  BaselineState,
  CorrectionView,
  GuardrailView,
  ImpactDefinition,
  ImpactRow,
  Prediction,
  ResultView,
  Verdict,
} from "./impact-read-model";

export const definitionAt = (definitions: ImpactDefinition[], position: number) =>
  definitions.find((definition) => definition.position === position) ?? null;

/**
 * The predicted scope of an agreed expectation. Its window reads like the closure's window, so the two can be compared.
 * A main metric with a Metric definition takes the definition's current name and unit; a Pass/fail check never has one.
 */
export function predictionOf(impact: ExpectedImpact, definitions: ImpactDefinition[]): Prediction {
  const saved = agreedResult(impact);
  const definition = saved.form === "numeric" ? definitionAt(definitions, 0) : null;
  const agreed = definition ? { ...saved, label: definition.name, unit: measurementUnitLabel(definition.unit) } : saved;
  const baselineState: BaselineState =
    agreed.form === "pass_fail"
      ? "not_applicable"
      : impact.kind === "measurement"
        ? impact.primary.noBaseline
          ? "new_capability"
          : impact.primary.current === null
            ? "unknown"
            : "known"
        : impact.kind === "metric" && impact.noBaseline === true
          ? "new_capability"
          : agreed.baseline === null
            ? "unknown"
            : "known";
  const baseline = baselineState === "known" ? agreed.baseline : null;
  const predictedChange = baseline !== null && agreed.target !== null ? agreed.target - baseline : null;
  const measurement = impact.kind === "measurement" ? impact.measurement : null;
  const window = windowOf(impact);
  return {
    definitionId: definition?.id ?? null,
    metric: agreed.label,
    form: agreed.form,
    unit: agreed.unit,
    changeUnit: changeUnitOf(agreed.form, agreed.unit),
    audience: measurement ? measurementAudienceLabel(measurement) : "All users",
    platform: measurement ? measurementPlatformLabel(measurement) : "All platforms",
    window,
    baselineState,
    baseline,
    target: agreed.target,
    predictedChange,
  };
}

/** The window as the agreed expectation records it, phrased the same way as a closed result's window. */
function windowOf(impact: ExpectedImpact): string {
  if (impact.kind === "measurement") {
    const { measurement } = impact;
    return measurement.exactDates
      ? `${plannedDay(measurement.startDate)} to ${plannedDay(measurement.endDate)}`
      : `${measurement.windowDays} days after release`;
  }
  return impact.kind === "verification" || impact.kind === "metric"
    ? `${impact.reviewAfterDays} days after release`
    : "";
}

function changeUnitOf(form: "numeric" | "pass_fail", unit: string): string | null {
  if (form === "pass_fail") return null;
  return unit === "%" ? "percentage points" : unit;
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

function windowOfRelease(release: ReleaseFact): string {
  if (release.windowKind === "fixed") return `${plannedDay(release.startDate)} to ${plannedDay(release.dueDate)}`;
  return `${daysBetween(release.startDate, release.dueDate)} days after release`;
}

/**
 * The saved position (see `ImpactRow.definitions`) of each guardrail `agreedResult` lists, in its order: a measurement
 * plan's guardrails count from 1 and skip any without a limit; older kinds number `guardrail` 1, then
 * `additionalGuardrails` from 2 (as `savedMetricsOf` does).
 */
export function guardrailPositions(impact: ExpectedImpact): number[] {
  if (impact.kind === "measurement")
    return impact.guardrails.flatMap((guardrail, index) => (guardrail.limit === null ? [] : [index + 1]));
  return [
    impact.guardrail ? [1] : [],
    (impact.additionalGuardrails ?? []).flatMap((guardrail, index) => (guardrail ? [index + 2] : [])),
  ].flat();
}

export function guardrailViews(row: ImpactRow, closure: OutcomeClosure): GuardrailView[] {
  const positions = guardrailPositions(closure.expected);
  return closure.guardrails.map((guardrail, index) => {
    const definition = definitionAt(row.definitions, positions[index] ?? -1);
    return {
      definitionId: definition?.id ?? null,
      metric: definition?.name ?? guardrail.metric,
      operator: guardrail.operator,
      limit: guardrail.limit,
      unit: definition ? measurementUnitLabel(definition.unit) : guardrail.unit,
      actual: guardrail.actual,
      held: guardrailHeld(guardrail),
    };
  });
}

/** The latest Correction of the actual result that stated a value of the closure's own form, if any. */
export function correctedResultOf(row: ImpactRow, closure: OutcomeClosure): ClosureCorrection | null {
  return (
    row.closureCorrections
      .filter((correction) => correction.field === "actual" && correction.value?.kind === closure.primary.kind)
      .sort((a, b) => a.revision - b.revision)
      .at(-1) ?? null
  );
}

/** The closing form's name for a Closed without a result reason (Rolled back). */
export const exceptionReasonLabel = (reasonCode: string) =>
  EXCEPTION_REASON_OPTIONS.find((option) => option.value === reasonCode)?.label ?? "Closed without a result";

const verdictOf = (passed: boolean | null): Verdict | null => (passed === null ? null : passed ? "good" : "bad");

export function measuredResult(row: ImpactRow, closure: OutcomeClosure): ResultView {
  const prediction = predictionOf(closure.expected, row.definitions);
  const recorded = {
    actual: closure.primary.kind === "numeric" ? closure.primary.actual : null,
    verdict: verdictOf(closure.primary.kind === "pass_fail" ? closure.primary.passed : null),
  };
  const correctedTo = correctedResultOf(row, closure)?.value ?? null;
  const actual = correctedTo ? (correctedTo.kind === "numeric" ? correctedTo.actual : null) : recorded.actual;
  const verdict = correctedTo
    ? verdictOf(correctedTo.kind === "pass_fail" ? correctedTo.passed : null)
    : recorded.verdict;
  // Change is measured from the value recorded before release (#151 decision 3). A release recorded before that has none,
  // so it keeps the planning baseline, and every view labels it as such. A new capability or unknown baseline has no change.
  const planned = prediction.baselineState === "known" ? prediction.baseline : null;
  const before = valueBeforeReleaseFor(row.releaseState, closure.release);
  const baselineSource: BaselineSource | null = planned === null ? null : before ? "release" : "planning";
  const baseline = baselineSource === "release" ? before!.value : planned;
  const change = baseline !== null && actual !== null ? actual - baseline : null;
  return {
    requestId: row.id,
    requestNumber: row.requestNumber,
    title: row.title,
    definitionId: prediction.definitionId,
    metric: prediction.metric,
    form: prediction.form,
    unit: prediction.unit,
    changeUnit: prediction.changeUnit,
    audience: prediction.audience,
    platform: prediction.platform,
    window: windowOfRelease(closure.release),
    baselineState: prediction.baselineState,
    baseline,
    baselineSource,
    plannedBaseline: prediction.baseline,
    actual,
    change,
    verdict,
    correctedFrom: correctedTo ? recorded : null,
    predictedTarget: prediction.target,
    predictedChange: prediction.predictedChange,
    releaseDate: closure.release.exposureDate,
    observedFrom: closure.observedFrom,
    observedTo: closure.observedTo,
    evidence: closure.evidence,
    guardrails: guardrailViews(row, closure),
    corrections: correctionsOf(row),
    requests: [{ requestId: row.id, requestNumber: row.requestNumber, title: row.title }],
  };
}

export function correctionsOf(row: ImpactRow): CorrectionView[] {
  return row.closureCorrections.map(({ field, correction, reason, at }) => ({ field, correction, reason, at }));
}
