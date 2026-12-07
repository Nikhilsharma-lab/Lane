/**
 * The impact read model: pure functions that turn a workspace's Request rows into the Impact page for one viewer:
 * My work (#155) and the Outcome report for a month, quarter or year (#208, which merged the earlier By project and
 * Whole org views), plus a Metric definition's uses (#203). Spec #151, #195.
 *
 * Screens render what this returns and compute no totals of their own. Visibility is applied here as well as
 * in the database query (src/lib/data/impact.ts), so a guest never receives another person's Request.
 *
 * Rules, all enforced here:
 * - A total is only ever a sum of results that share a Metric definition, audience (platform included) and window
 *   (#201): one line per match, named with the definition's current name and counted in its unit. Two definitions
 *   with the same name never share a line; a merged definition counts as the one it was merged into, and an archived
 *   one still counts. A metric the Metrics library can't place, and every Pass/fail check (never a definition), keeps
 *   a line per saved name and unit, never shared with a definition's. Percentages are never summed.
 * - Verified (pass/fail) results are tallied as good or bad, never summed.
 * - A result shared by several Requests (the same observation) is counted once; every Request is listed.
 * - A result corrected after closing counts at its latest corrected value (`correctedFrom` keeps the value recorded at
 *   closing); a text-only Correction from before corrected values were recorded leaves the closing value counted.
 * - Operational work and Requests closed without a result are never in a line or total.
 * - A Request is in the period of its release date (UTC). One never Released is in no period, except one closed without a
 *   result before any Release: it is listed (never as shipped or in a total) in the period it was closed (UTC).
 * - Nothing per person: no totals, averages, scores or rankings for anyone.
 */
import type { ClosureCorrection, OutcomeClosure, OutcomeException } from "./request-outcome";
import type { MetricUnit } from "./metric-definition-rules";
import type { ExpectedImpact } from "./request-impact";
import { requesterOf, type JourneyLabel } from "./request-journey";
import type { ReleaseState } from "./request-release";
import type { WorkspacePermission } from "./auth-guard";
import type { ImpactPeriod, Quarter } from "./impact-period";
import { entryOf, learnedOf, visibleTo } from "./impact-read-model-entries";
import { buildOutcomeReport, type OutcomeReport } from "./impact-read-model-outcome-report";

/** A Viewer (#210) reads exactly what a Member reads; only a Guest is narrowed to their own Requests. */
export type ImpactViewer = { userId: string; orgId: string; role: WorkspacePermission };
export type ImpactOptions = {
  /** The time the page is read at. Time is a parameter: the read model never reads the clock. */
  now: Date;
  period?: ImpactPeriod | null;
  /** The workspace's Quarter notes (#209), each with its last editor's name. The loader reads only the period's quarters. */
  quarterNotes?: QuarterNote[];
};

/** A workspace's Quarter note as the loader gives it: plain text, who last edited it (by name) and when. */
export type QuarterNote = { year: number; quarter: Quarter; text: string; editorName: string; editedAt: string };

/** One Request, as the read model needs it. Load it from the database with src/lib/data/impact.ts. */
export type ImpactRow = {
  id: string;
  orgId: string;
  requestNumber: number;
  title: string;
  /** The problem the Request states: its reframed problem, else its description. */
  problem: string;
  createdBy: string;
  /** The Member who took a Guest submission on (#212): the Requester unless it was handed over since. */
  takenOnBy: string | null;
  assignedTo: string | null;
  projectId: string | null;
  projectName: string | null;
  status: "open" | "in_progress" | "done";
  releaseState: ReleaseState | null;
  outcomeClosure: OutcomeClosure | null;
  exceptionClosure: OutcomeException | null;
  closureCorrections: ClosureCorrection[];
  expectedImpact: ExpectedImpact | null;
  noMeasurableImpactReason: string | null;
  followUpOf: string | null;
  /** When the Request was filed: the order of its Same problem group's Iterations (#218). */
  createdAt: Date;
  /** The Same problem group the Request is in (#218), or null. Never a Follow-up's link, which is `followUpOf`. */
  sameProblemGroup: string | null;
  /**
   * The Metric definitions this Request's metrics count under now (after any merge), by saved position: 0 the main
   * metric, then guardrails from 1. They resolve the prediction a result is judged against: the closed result's
   * `expected` once Closed, otherwise the Expected impact. A metric with no entry has no definition (a Pass/fail check,
   * or one the library can't place). The loader fills this through the Metrics library (`resolveSavedMetrics`).
   */
  definitions: ImpactDefinition[];
};

/** A Metric definition one of a Request's metrics resolves to, at its saved position. */
export type ImpactDefinition = { position: number; id: string; name: string; unit: MetricUnit };

export type BaselineState = "known" | "unknown" | "new_capability" | "not_applicable";
/** Where a known baseline came from: the value recorded before release, or (a release from before #151 decision 3) the planning baseline. */
export type BaselineSource = "release" | "planning";
export type Verdict = "good" | "bad";
export type RequestRef = { requestId: string; requestNumber: number; title: string };

/** A predicted result: what was agreed before release. */
export type Prediction = {
  /** The Metric definition the main metric counts under, or null (a Pass/fail check, or a metric the library can't place). */
  definitionId: string | null;
  /** The definition's current name, else the name the Request saved. */
  metric: string;
  form: "numeric" | "pass_fail";
  unit: string;
  changeUnit: string | null;
  audience: string;
  platform: string;
  window: string;
  baselineState: BaselineState;
  baseline: number | null;
  target: number | null;
  predictedChange: number | null;
};

export type CorrectionView = { field: string; correction: string; reason: string; at: string };
export type GuardrailView = {
  definitionId: string | null;
  metric: string;
  operator: string;
  limit: number;
  unit: string;
  actual: number;
  held: boolean;
};

/** One measured result for one Request. `requests` lists every Request that shares it (one, unless shared). */
export type ResultView = {
  requestId: string;
  requestNumber: number;
  title: string;
  definitionId: string | null;
  metric: string;
  form: "numeric" | "pass_fail";
  unit: string;
  changeUnit: string | null;
  audience: string;
  platform: string;
  window: string;
  baselineState: BaselineState;
  /** The baseline the change is measured from: the value before release, else the planning baseline (legacy). */
  baseline: number | null;
  baselineSource: BaselineSource | null;
  /** The planning baseline entered at Request creation, shown beside the predicted change so the plan stays visible. */
  plannedBaseline: number | null;
  /** The actual result counted: the latest corrected value, else the one recorded at closing. */
  actual: number | null;
  change: number | null;
  verdict: Verdict | null;
  /** The result as recorded at closing, set only when a Correction stated another value (shown marked "corrected"). */
  correctedFrom: { actual: number | null; verdict: Verdict | null } | null;
  predictedTarget: number | null;
  predictedChange: number | null;
  releaseDate: string;
  observedFrom: string;
  observedTo: string;
  evidence: string;
  guardrails: GuardrailView[];
  corrections: CorrectionView[];
  requests: RequestRef[];
};

/**
 * Results that share a Metric definition, audience and window (without a definition: the same saved name and unit).
 * `summed` is set only for numeric lines that are not percentages.
 */
export type ResultLine = {
  definitionId: string | null;
  metric: string;
  form: "numeric" | "pass_fail";
  unit: string;
  changeUnit: string | null;
  audience: string;
  platform: string;
  window: string;
  results: ResultView[];
  count: number;
  summed: { count: number; change: number | null } | null;
  /** Verified results tallied as good or bad. Never summed as numbers, and never a neutral count (neutral is not produced). */
  verdicts: { good: number; bad: number } | null;
};

export type DueItem = {
  requestId: string;
  requestNumber: number;
  title: string;
  projectName: string | null;
  metric: string;
  predicted: Prediction;
  dueDate: string;
  dueLabel: string;
};

/** One Request as a list row, in My work and beneath each Project. */
export type RequestEntry = {
  requestId: string;
  requestNumber: number;
  title: string;
  projectId: string | null;
  projectName: string | null;
  journey: JourneyLabel;
  operationalReason: string | null;
  predicted: Prediction | null;
  result: ResultView | null;
  stillDue: DueItem | null;
  /** `label` names the closing form's reason (Rolled back); `reason` is its details, which may be empty. */
  closedWithoutResult: { reasonCode: string; label: string; reason: string } | null;
  corrections: CorrectionView[];
  releaseDate: string | null;
  followUpOf: string | null;
  /** The follow-up Requests linked to this one that the viewer may see (spec US7). */
  followUps: RequestRef[];
};

/**
 * A row of My work or a teammate's list: the Request, the role the person had, and What we learned once it is closed
 * (#283). Lists run closed results first, newest closing first, then open Requests (`entriesForPerson`).
 */
export type MyWorkEntry = RequestEntry & { role: "requester" | "picker" | "both"; learned: LearnedLine | null };

/** The Impact page (#208): My work for everyone, and the Outcome report for everyone except a guest (null for a guest). */
export type ImpactDashboard = {
  myWork: { requests: MyWorkEntry[] };
  outcomeReport: OutcomeReport | null;
};

/** When a Request was closed, with or without a result; null while it is open. */
function closedAtOf(row: ImpactRow): string | null {
  return row.outcomeClosure?.closedAt ?? row.exceptionClosure?.closedAt ?? null;
}

/**
 * The order of every person's list (#283): closed Requests first, newest closing first, then open Requests, each part
 * in Request number order where it ties. The read model is the only place that orders a list.
 */
function closedFirst(a: ImpactRow, b: ImpactRow): number {
  const [closedA, closedB] = [closedAtOf(a), closedAtOf(b)];
  if (closedA !== null && closedB !== null)
    return Date.parse(closedB) - Date.parse(closedA) || a.requestNumber - b.requestNumber;
  if (closedA !== null || closedB !== null) return closedA === null ? 1 : -1;
  return a.requestNumber - b.requestNumber;
}

/** The Requests one person requested or picked up, from the rows a viewer may see, marked by the role they had. */
function entriesForPerson(visible: ImpactRow[], personId: string, now: Date): MyWorkEntry[] {
  const theirs = visible.filter((row) => requesterOf(row) === personId || row.assignedTo === personId);
  return theirs.sort(closedFirst).map((row) => {
    const requester = requesterOf(row) === personId;
    const picker = row.assignedTo === personId;
    const role: MyWorkEntry["role"] = requester && picker ? "both" : requester ? "requester" : "picker";
    return { ...entryOf(row, now, visible), role, learned: learnedOf(row) };
  });
}

/**
 * A teammate's list (spec story 12): the same entries as My work, for one person, shown to a non-guest viewer.
 * Null for a guest, who has no view of anyone else's Requests. Holds no totals, averages, scores or rankings.
 */
export function buildTeammateWork(
  viewer: ImpactViewer,
  rows: ImpactRow[],
  personId: string,
  options: ImpactOptions,
): MyWorkEntry[] | null {
  if (viewer.role === "guest") return null;
  return entriesForPerson(visibleTo(viewer, rows), personId, options.now);
}

/** A person a non-guest may open a list for, by name. */
export type Teammate = { id: string; name: string };

/**
 * The people a viewer may open a list for (spec story 12): everyone who requested or picked up a Request the viewer
 * can see, except the viewer. Null for a guest, who has no view of anyone else. Sorted and without repeats.
 */
export function teammateIdsOf(viewer: ImpactViewer, rows: ImpactRow[]): string[] | null {
  if (viewer.role === "guest") return null;
  const people = new Set<string>();
  for (const row of visibleTo(viewer, rows)) {
    people.add(requesterOf(row));
    if (row.assignedTo) people.add(row.assignedTo);
  }
  people.delete(viewer.userId);
  return [...people].sort();
}

/**
 * The Impact page for one viewer (#208): My work (unchanged since #155) and the Outcome report for the chosen period.
 * The period only shapes the report; My work lists every Request the viewer requested or picked up.
 */
export function buildImpactDashboard(viewer: ImpactViewer, rows: ImpactRow[], options: ImpactOptions): ImpactDashboard {
  const { now } = options;
  const myWork = entriesForPerson(visibleTo(viewer, rows), viewer.userId, now);
  return { myWork: { requests: myWork }, outcomeReport: buildOutcomeReport(viewer, rows, options) };
}

/**
 * What we learned (#209): the line given at closing, or its latest Correction marked corrected. The Request page keeps
 * the original beside every Correction; the report shows the current wording.
 */
export type LearnedLine = { text: string; corrected: boolean };
