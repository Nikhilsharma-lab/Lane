import type { ImpactDefinition, ImpactRow, ImpactViewer } from "./impact-read-model";
import { buildOutcomeReport } from "./impact-read-model-outcome-report";
import type { ImpactPeriod } from "./impact-period";
import type { ExpectedImpact } from "./request-impact";
import type { OutcomeClosure, OutcomeException } from "./request-outcome";
import type { ReleaseFact, ReleaseState } from "./request-release";

export const NOW = new Date("2026-10-23T12:00:00.000Z");
const ORG = "org_impact";
export const ADMIN = "user_admin";
export const MEMBER = "user_member";
export const LEADER = "user_leader";
/** A Viewer (#210), who reads what a Member reads (#666: every Request in the workspace). */
export const READER = "user_reader";

export const viewer = (userId: string, role: ImpactViewer["role"]): ImpactViewer => ({ userId, orgId: ORG, role });
export const ADMIN_VIEWER = viewer(ADMIN, "admin");
export const MEMBER_VIEWER = viewer(MEMBER, "member");
export const LEADER_VIEWER = viewer(LEADER, "member");
export const READER_VIEWER = viewer(READER, "viewer");

/** A measurement plan: percent conversion by default, 40 now, 50 predicted, 30 days after release. */
export function plan(
  over: {
    key?: "conversion" | "adoption" | "check";
    unit?: "percent" | "count" | "seconds";
    current?: number | null;
    target?: number | null;
    noBaseline?: boolean;
    audience?: "all" | "new";
    windowDays?: 30 | 90;
  } = {},
): ExpectedImpact {
  return {
    kind: "measurement",
    version: 4,
    primary: {
      key: over.key ?? "conversion",
      name: "",
      unit: over.unit ?? "percent",
      current: over.current === undefined ? 40 : over.current,
      target: over.target === undefined ? 50 : over.target,
      noBaseline: over.noBaseline ?? false,
      check: "",
    },
    measurement: {
      audience: over.audience ?? "all",
      platform: "all",
      windowDays: over.windowDays ?? 30,
      exactDates: false,
      startDate: "",
      endDate: "",
    },
    guardrails: [],
  };
}

/** Released 10 Aug 2026, result due 9 Sep 2026 (30 days after release). */
export const RELEASE_AUG = releaseFact("2026-08-10", "2026-09-09");
/** Released 1 Oct 2026, due 31 Oct 2026: still measuring at NOW. */
export const RELEASE_OCT = releaseFact("2026-10-01", "2026-10-31");

export function releaseFact(exposureDate: string, dueDate: string): ReleaseFact {
  return {
    exposureDate,
    audience: "all",
    evidence: "Released to all users",
    dueDate,
    startDate: exposureDate,
    windowKind: "relative",
  };
}

export function releaseState(ownerId: string, release: ReleaseFact | null): ReleaseState {
  return { version: 1, ownerId, release, history: [] };
}

export function measuredClosure(
  expected: ExpectedImpact,
  release: ReleaseFact,
  actual: number,
  over: { evidence?: string; observedFrom?: string; observedTo?: string; passed?: boolean } = {},
): OutcomeClosure {
  const primary =
    over.passed === undefined
      ? { kind: "numeric" as const, actual, unit: "%" }
      : { kind: "pass_fail" as const, passed: over.passed };
  return {
    version: 1,
    kind: "measured",
    actorId: "user_requester",
    ownerId: "user_requester",
    closedAt: "2026-09-10T09:00:00.000Z",
    operationId: `op-${actual}-${over.evidence ?? "default"}`,
    fingerprint: "fp",
    expected,
    release,
    primary,
    guardrails: [],
    evidence: over.evidence ?? "Dashboard export",
    observedFrom: over.observedFrom ?? release.startDate,
    observedTo: over.observedTo ?? release.dueDate,
    revision: 1,
  };
}

export function row(over: Partial<ImpactRow> & Pick<ImpactRow, "id" | "requestNumber" | "createdBy">): ImpactRow {
  return {
    orgId: ORG,
    title: `Request ${over.requestNumber}`,
    problem: `Problem ${over.requestNumber}`,
    assignedTo: null,
    projectId: null,
    projectName: null,
    status: "open",
    releaseState: null,
    outcomeClosure: null,
    exceptionClosure: null,
    closureCorrections: [],
    expectedImpact: plan(),
    noMeasurableImpactReason: null,
    followUpOf: null,
    definitions: [],
    // Filed one day apart, in number order, unless a test says otherwise.
    createdAt: new Date(Date.UTC(2026, 0, over.requestNumber)),
    sameProblemGroup: null,
    ...over,
  };
}

/** Every key anywhere in an output, for the no-aggregate-per-person rule. */
export function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
  return [];
}

export const requestIds = (entries: { requestNumber: number }[]) => entries.map((entry) => entry.requestNumber);

export const YEAR_2026: ImpactPeriod = { kind: "year", year: 2026 };
/** The Outcome report's totals for a period (2026 unless given): where the #151 and #201 totals rules show. */
export const totalsOf = (rows: ImpactRow[], period: ImpactPeriod = YEAR_2026, who: ImpactViewer = ADMIN_VIEWER) =>
  buildOutcomeReport(who, rows, { now: NOW, period }).totals!;
/** Every Request in the report's Project sections, for a period (2026 unless given). */
export const reportEntries = (rows: ImpactRow[], period: ImpactPeriod = YEAR_2026, who: ImpactViewer = ADMIN_VIEWER) =>
  buildOutcomeReport(who, rows, { now: NOW, period }).projects.flatMap((section) => section.requests);

/** A Metric definition as the Metrics library resolves it for a Request's metric at `position` (0 the main metric). */
export const ADOPTERS = { id: "def-adopters", name: "Adopters", unit: "count" as const };
export const definedAs = (
  definition: { id: string; name: string; unit: ImpactDefinition["unit"] },
  position = 0,
): ImpactDefinition => ({ position, ...definition });

/** A Request closed with a measured result `actual` on `expected`, its main metric resolved to `definition`. */
export function closedRow(
  id: string,
  requestNumber: number,
  expected: ExpectedImpact,
  actual: number,
  definitions: ImpactDefinition[],
  over: Partial<ImpactRow> = {},
): ImpactRow {
  return row({
    id,
    requestNumber,
    createdBy: MEMBER,
    status: "done",
    releaseState: releaseState(MEMBER, RELEASE_AUG),
    expectedImpact: expected,
    outcomeClosure: measuredClosure(expected, RELEASE_AUG, actual, { evidence: `evidence ${id}` }),
    definitions,
    ...over,
  });
}

/** Closed without a result for `reasonCode`, on the August release unless `release` says otherwise. */
export function exceptionClosure(
  reasonCode: OutcomeException["reasonCode"],
  reason: string,
  release: ReleaseFact | null = RELEASE_AUG,
): OutcomeException {
  return {
    version: 1,
    kind: "exception",
    reasonCode,
    reason,
    actorId: MEMBER,
    ownerId: MEMBER,
    closedAt: "2026-09-10T09:00:00.000Z",
    operationId: `op-${reasonCode}-${reason}`,
    fingerprint: "fp",
    release,
    revision: 1,
  };
}

export const Q3: ImpactPeriod = { kind: "quarter", year: 2026, quarter: 3 };
export const AUGUST: ImpactPeriod = { kind: "month", year: 2026, month: 8 };
