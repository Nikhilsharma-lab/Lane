import {
  agreedResult,
  CORRECTION_FIELD_OPTIONS,
  EXCEPTION_REASON_OPTIONS,
  type ClosureCorrection,
  type ExceptionReason,
} from "./request-outcome";
import { measurementUnitLabel } from "./request-measurement";
import { impactStateOf, type ExpectedImpact } from "./request-impact";
import { journeyStatus, type JourneyLabel } from "./request-journey";
import { releaseMeasurement } from "./request-release-facts";
import { utcDay } from "./utc-day";
import { inPeriod, periodLabel, quarterOf, quartersOf, type ImpactPeriod, type Quarter } from "./impact-period";
import type {
  GuardrailView,
  ImpactOptions,
  ImpactRow,
  ImpactViewer,
  LearnedLine,
  Prediction,
  QuarterNote,
  RequestRef,
  ResultLine,
  ResultView,
} from "./impact-read-model";
import {
  correctedResultOf,
  definitionAt,
  guardrailPositions,
  guardrailViews,
  measuredResult,
  predictionOf,
} from "./impact-read-model-results";
import {
  byProjectGroups,
  byRequestNumber,
  followUpsOf,
  learnedOf,
  releaseDateOf,
  visibleTo,
} from "./impact-read-model-entries";
import { linesOf } from "./impact-read-model-totals";
import { iterationNotes, type IterationNote } from "./impact-read-model-iterations";

/** A guardrail as the report shows it: its limit, and what was measured once the result is recorded (null until then). */
export type ReportGuardrail = Omit<GuardrailView, "actual" | "held"> & { actual: number | null; held: boolean | null };

/** What a Released Request did: its measured result, the date its result is due, or operational work (never measured). */
export type ReportOutcome =
  | { kind: "measured"; result: ResultView }
  | { kind: "still_due"; dueDate: string; dueLabel: string }
  | { kind: "operational"; reason: string };

/** One Request Released in the report's period, in its current Project's section. */
export type OutcomeReportEntry = RequestRef & {
  problem: string;
  journey: JourneyLabel;
  releaseDate: string;
  predicted: Prediction | null;
  outcome: ReportOutcome;
  guardrails: ReportGuardrail[];
  corrected: CorrectedValue[];
  /** What we learned (#209), or null when it wasn't given. */
  learned: LearnedLine | null;
  /** The Follow-up Requests linked to this one that the viewer may see. */
  followUps: RequestRef[];
  /** Its place among the attempts at its problem (#218), "3rd iteration", or null when it is in no Same problem group. */
  iteration: IterationNote | null;
};

/**
 * A closed record's part as its latest Correction words it, shown marked "corrected". The record itself never changes;
 * the Request page shows the original beside every Correction. A stated corrected result is in `ResultView` instead.
 */
export type CorrectedValue = { field: ClosureCorrection["field"]; label: string; value: string; at: string };

/**
 * A Request closed without a result: Released in the period, or (`releaseDate` null) closed in the period before any
 * Release. `closedOn` is the UTC day it was closed.
 */
export type ReportClosedItem = RequestRef & {
  problem: string;
  projectName: string | null;
  releaseDate: string | null;
  closedOn: string;
  reason: string;
  corrected: CorrectedValue[];
  learned: LearnedLine | null;
  iteration: IterationNote | null;
};

/** One quarter's place for its Quarter note at the end of the report (#209): the note, or null when none is written. */
export type QuarterNoteSlot = {
  year: number;
  quarter: Quarter;
  label: string;
  note: Omit<QuarterNote, "year" | "quarter"> | null;
};

/** Closed without a result, one group per reason that has any, in the closing form's order. */
export type ReportClosedGroup = { reasonCode: ExceptionReason; label: string; requests: ReportClosedItem[] };

/** A current Project's section of the report, or "No Project" (last). */
export type OutcomeReportSection = { projectId: string | null; name: string; requests: OutcomeReportEntry[] };

/** The Outcome report (#208): what was Released in one month, quarter or year, and what it did. Nothing by person. */
export type OutcomeReport = {
  period: ImpactPeriod;
  /** The UTC date the report is up to date as of: it is live, read when the page is opened. */
  asOf: string;
  /**
   * Requests Released in the period: all of them, those with a measured result and those still due; and those closed
   * without a result, Released in the period or closed in it before any Release.
   */
  atAGlance: { shipped: number; measured: number; stillDue: number; closedWithoutResult: number };
  /** One line per Metric definition match (#151 rules, #201). Quarters and years only: null for a month, so small samples don't mislead. */
  totals: ResultLine[] | null;
  projects: OutcomeReportSection[];
  closedWithoutResult: ReportClosedGroup[];
  /** Set only when nothing was Released in the period, nor closed in it before any Release. */
  emptyMessage: string | null;
  /** The Quarter notes the report ends with: the quarter's own, all four of a year's (empty ones included), none for a month. */
  quarterNotes: QuarterNoteSlot[];
};

/** A Request's guardrails: as measured once its result is recorded, else the limits it agreed, under each definition's current name. */
function reportGuardrails(row: ImpactRow, source: ExpectedImpact | null): ReportGuardrail[] {
  if (row.outcomeClosure) return guardrailViews(row, row.outcomeClosure);
  if (!source) return [];
  const positions = guardrailPositions(source);
  return agreedResult(source).guardrails.map((guardrail, index) => {
    const definition = definitionAt(row.definitions, positions[index] ?? -1);
    return {
      definitionId: definition?.id ?? null,
      metric: definition?.name ?? guardrail.metric,
      operator: guardrail.operator,
      limit: guardrail.limit,
      unit: definition ? measurementUnitLabel(definition.unit) : guardrail.unit,
      actual: null,
      held: null,
    };
  });
}

function reportEntryOf(
  row: ImpactRow,
  releaseDate: string,
  now: Date,
  visible: ImpactRow[],
  notes: Map<string, IterationNote>,
): OutcomeReportEntry {
  const state = impactStateOf(row);
  const source = row.outcomeClosure?.expected ?? (state.kind === "measured" ? state.plan : null);
  const release = row.releaseState?.release ?? null;
  const outcome: ReportOutcome = row.outcomeClosure
    ? { kind: "measured", result: measuredResult(row, row.outcomeClosure) }
    : state.kind === "operational"
      ? { kind: "operational", reason: state.reason }
      : { kind: "still_due", dueDate: release!.dueDate, dueLabel: releaseMeasurement(release, now)!.label };
  return {
    requestId: row.id,
    requestNumber: row.requestNumber,
    title: row.title,
    problem: row.problem,
    journey: journeyStatus(row).label,
    releaseDate,
    predicted: source ? predictionOf(source, row.definitions) : null,
    outcome,
    guardrails: reportGuardrails(row, source),
    corrected: correctedValues(row),
    learned: learnedOf(row),
    followUps: followUpsOf(row, visible),
    iteration: notes.get(row.id) ?? null,
  };
}

function quarterNoteSlots(period: ImpactPeriod, notes: QuarterNote[]): QuarterNoteSlot[] {
  return quartersOf(period).map(({ year, quarter }) => {
    const found = notes.find((note) => note.year === year && note.quarter === quarter);
    return {
      year,
      quarter,
      label: periodLabel({ kind: "quarter", year, quarter }),
      note: found ? { text: found.text, editorName: found.editorName, editedAt: found.editedAt } : null,
    };
  });
}

/**
 * The latest Correction of each corrected field, in the Correction form's field order. What we learned has its own line
 * (`learnedOf`), and an actual result corrected to a stated value shows in the result itself (`correctedFrom`).
 */
function correctedValues(row: ImpactRow): CorrectedValue[] {
  const statedResult = row.outcomeClosure ? correctedResultOf(row, row.outcomeClosure) : null;
  return CORRECTION_FIELD_OPTIONS.filter(
    ({ value }) => value !== "learned" && !(value === "actual" && statedResult),
  ).flatMap(({ value: field, label }) => {
    const latest = row.closureCorrections
      .filter((correction) => correction.field === field)
      .sort((a, b) => a.revision - b.revision)
      .at(-1);
    return latest ? [{ field, label, value: latest.correction, at: latest.at }] : [];
  });
}

function closedGroups(
  closed: { row: ImpactRow; releaseDate: string | null }[],
  notes: Map<string, IterationNote>,
): ReportClosedGroup[] {
  return EXCEPTION_REASON_OPTIONS.flatMap(({ value: reasonCode, label }) => {
    const requests = byRequestNumber(
      closed.flatMap(({ row, releaseDate }) =>
        row.exceptionClosure?.reasonCode === reasonCode
          ? [
              {
                requestId: row.id,
                requestNumber: row.requestNumber,
                title: row.title,
                problem: row.problem,
                projectName: row.projectName,
                releaseDate,
                closedOn: utcDay(new Date(row.exceptionClosure.closedAt)),
                reason: row.exceptionClosure.reason,
                corrected: correctedValues(row),
                learned: learnedOf(row),
                iteration: notes.get(row.id) ?? null,
              },
            ]
          : [],
      ),
    );
    return requests.length > 0 ? [{ reasonCode, label, requests }] : [];
  });
}

/**
 * The Outcome report for a viewer and a period (#208, spec stories 88–103), grouped by release date (UTC). Null for a
 * guest, who receives nothing. With no period chosen it reports the current quarter.
 */
export function buildOutcomeReport(
  viewer: ImpactViewer,
  rows: ImpactRow[],
  options: ImpactOptions,
): OutcomeReport | null {
  if (viewer.role === "guest") return null;
  const { now } = options;
  const period = options.period ?? quarterOf(now);
  const visible = visibleTo(viewer, rows);
  const released = visible.flatMap((row) => {
    const releaseDate = releaseDateOf(row);
    return releaseDate !== null && inPeriod(releaseDate, period) ? [{ row, releaseDate }] : [];
  });
  // Closed without a result before any Release: never shipped, so it belongs to the period it was closed in.
  const closedUnreleased = visible.flatMap((row) =>
    row.exceptionClosure &&
    releaseDateOf(row) === null &&
    inPeriod(utcDay(new Date(row.exceptionClosure.closedAt)), period)
      ? [{ row, releaseDate: null }]
      : [],
  );
  const closed = [...released.filter(({ row }) => row.exceptionClosure), ...closedUnreleased];
  // Closed without a result has its own list, by reason; every other Released Request sits in its current Project.
  const notes = iterationNotes(visible);
  const projects = byProjectGroups(
    released.flatMap(({ row, releaseDate }) =>
      row.exceptionClosure ? [] : [{ row, use: reportEntryOf(row, releaseDate, now, visible, notes) }],
    ),
  ).map(({ projectId, name, uses }) => ({ projectId, name, requests: uses }));
  const atAGlance = {
    shipped: released.length,
    measured: released.filter(({ row }) => row.outcomeClosure).length,
    // Operational work is never measured, so it is never still due, even once Released.
    stillDue: projects.flatMap((section) => section.requests).filter((entry) => entry.outcome.kind === "still_due")
      .length,
    closedWithoutResult: closed.length,
  };
  const results = released.flatMap(({ row }) => (row.outcomeClosure ? [measuredResult(row, row.outcomeClosure)] : []));
  const totals = period.kind === "month" ? null : linesOf(results);
  return {
    period,
    asOf: utcDay(now),
    atAGlance,
    totals,
    projects,
    closedWithoutResult: closedGroups(closed, notes),
    emptyMessage:
      released.length === 0 && closed.length === 0 ? `Nothing was Released in ${periodLabel(period)}.` : null,
    quarterNotes: quarterNoteSlots(period, options.quarterNotes ?? []),
  };
}
