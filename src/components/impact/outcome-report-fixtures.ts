import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ImpactPeriod } from "@/lib/impact-period";
import type { ImpactRow, ImpactViewer, QuarterNote } from "@/lib/impact-read-model";
import { buildOutcomeReport } from "@/lib/impact-read-model-outcome-report";
import type { ExpectedImpact } from "@/lib/request-impact";
import type { ClosureCorrection, OutcomeClosure, OutcomeException } from "@/lib/request-outcome";
import type { ReleaseFact, ReleaseState } from "@/lib/request-release";
import { OutcomeReportView } from "./outcome-report";

// The Outcome report tab (#208), rendered as markup: what a reader and a screen reader receive. Every number comes
// from the read model; these tests check the words around them.

const NOW = new Date("2026-10-23T12:00:00.000Z");
const ORG = "org_report";
const MEMBER_ID = "user_member";
const MEMBER: ImpactViewer = { userId: MEMBER_ID, orgId: ORG, role: "member" };
const Q3: ImpactPeriod = { kind: "quarter", year: 2026, quarter: 3 };
const AUGUST: ImpactPeriod = { kind: "month", year: 2026, month: 8 };

const AUG: ReleaseFact = {
  exposureDate: "2026-08-10",
  audience: "all",
  evidence: "Released to all users",
  dueDate: "2026-09-09",
  startDate: "2026-08-10",
  windowKind: "relative",
};
const AUG_DUE_LATER: ReleaseFact = {
  ...AUG,
  exposureDate: "2026-08-20",
  startDate: "2026-08-20",
  dueDate: "2026-11-18",
};

function plan(
  over: {
    key?: "conversion" | "adoption" | "check";
    unit?: "percent" | "count";
    current?: number;
    target?: number;
  } = {},
): ExpectedImpact {
  return {
    kind: "measurement",
    version: 4,
    primary: {
      key: over.key ?? "conversion",
      name: "",
      unit: over.unit ?? "percent",
      current: over.current ?? 40,
      target: over.target ?? 50,
      noBaseline: false,
      check: "",
    },
    measurement: { audience: "all", platform: "all", windowDays: 30, exactDates: false, startDate: "", endDate: "" },
    guardrails: [],
  } as ExpectedImpact;
}
const ADOPTION = plan({ key: "adoption", unit: "count", current: 100, target: 150 });

const released = (release: ReleaseFact): ReleaseState => ({ version: 1, ownerId: MEMBER_ID, release, history: [] });

function closure(
  expected: ExpectedImpact,
  actual: number,
  evidence: string,
  over: Partial<OutcomeClosure> = {},
): OutcomeClosure {
  return {
    version: 1,
    kind: "measured",
    actorId: MEMBER_ID,
    ownerId: MEMBER_ID,
    closedAt: "2026-09-10T09:00:00.000Z",
    operationId: `op-${evidence}`,
    fingerprint: "fp",
    expected,
    release: AUG,
    primary: { kind: "numeric", actual, unit: "%" },
    guardrails: [],
    evidence,
    observedFrom: AUG.startDate,
    observedTo: AUG.dueDate,
    revision: 1,
    ...over,
  } as OutcomeClosure;
}

function exception(reasonCode: OutcomeException["reasonCode"], reason: string): OutcomeException {
  return {
    version: 1,
    kind: "exception",
    reasonCode,
    reason,
    actorId: MEMBER_ID,
    ownerId: MEMBER_ID,
    closedAt: "2026-09-10T09:00:00.000Z",
    operationId: `op-${reason}`,
    fingerprint: "fp",
    release: AUG,
    revision: 1,
  };
}

function row(over: Partial<ImpactRow> & Pick<ImpactRow, "id" | "requestNumber">): ImpactRow {
  return {
    orgId: ORG,
    title: `Request ${over.requestNumber}`,
    problem: `Problem ${over.requestNumber}`,
    createdBy: MEMBER_ID,
    takenOnBy: null,
    assignedTo: null,
    projectId: null,
    projectName: null,
    status: "done",
    releaseState: released(AUG),
    outcomeClosure: null,
    exceptionClosure: null,
    closureCorrections: [],
    expectedImpact: plan(),
    noMeasurableImpactReason: null,
    followUpOf: null,
    definitions: [],
    createdAt: new Date(Date.UTC(2026, 0, over.requestNumber)),
    sameProblemGroup: null,
    ...over,
  };
}

const correction: ClosureCorrection = {
  operationId: "op-c",
  fingerprint: "fc",
  actorId: MEMBER_ID,
  at: "2026-09-12T09:00:00.000Z",
  field: "actual",
  correction: "48%",
  reason: "Wrong export",
  revision: 2,
};

const ROWS: ImpactRow[] = [
  row({
    id: "a",
    requestNumber: 1,
    title: "Shorter checkout",
    problem: "Shoppers abandon checkout at the address step",
    projectId: "p1",
    projectName: "Checkout",
    outcomeClosure: closure(plan(), 46, "e1"),
    closureCorrections: [correction],
  }),
  row({
    id: "b",
    requestNumber: 2,
    projectId: "p1",
    projectName: "Checkout",
    expectedImpact: ADOPTION,
    outcomeClosure: closure(ADOPTION, 130, "e2"),
  }),
  row({
    id: "c",
    requestNumber: 3,
    releaseState: released(AUG_DUE_LATER),
    expectedImpact: {
      ...plan(),
      guardrails: [
        {
          key: "support",
          definitionId: null,
          name: "",
          unit: "percent",
          current: 2,
          noBaseline: false,
          operator: "at_most",
          limit: 5,
        },
      ],
    } as ExpectedImpact,
  }),
  row({ id: "d", requestNumber: 4, exceptionClosure: exception("rolled_back", "Broke checkout on Safari") }),
  row({ id: "e", requestNumber: 5, exceptionClosure: exception("cannot_measure", "No event data") }),
  row({ id: "f", requestNumber: 6, status: "open", releaseState: null, followUpOf: "a" }),
];

function html(
  period: ImpactPeriod,
  rows: ImpactRow[] = ROWS,
  extra: { quarterNotes?: QuarterNote[]; quarterNoteEditor?: { orgId: string } | null } = {},
) {
  return renderToStaticMarkup(
    createElement(OutcomeReportView, {
      report: buildOutcomeReport(MEMBER, rows, { now: NOW, period, quarterNotes: extra.quarterNotes })!,
      quarterNoteEditor: extra.quarterNoteEditor ?? null,
    }),
  );
}

const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

/** The text of one section, from its heading to the next heading of the same level. */
function section(markup: string, heading: string, level = 2): string {
  const body = text(markup);
  const start = body.indexOf(` ${heading} `);
  if (start < 0) return "";
  const headings = [...markup.matchAll(new RegExp(`<h${level}[^>]*>(.*?)</h${level}>`, "g"))].map((match) =>
    text(match[1]).trim(),
  );
  const next = headings[headings.indexOf(heading) + 1];
  const end = next ? body.indexOf(` ${next} `, start + 1) : -1;
  return end < 0 ? body.slice(start) : body.slice(start, end);
}

export {
  ADOPTION,
  AUG,
  AUGUST,
  MEMBER_ID,
  ORG,
  Q3,
  ROWS,
  closure,
  correction,
  exception,
  html,
  plan,
  row,
  section,
  text,
};
