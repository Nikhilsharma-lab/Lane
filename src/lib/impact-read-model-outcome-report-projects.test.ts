import { describe, expect, it } from "vitest";
import type { ImpactRow } from "./impact-read-model";
import { buildOutcomeReport } from "./impact-read-model-outcome-report";
import {
  NOW,
  MEMBER,
  MEMBER_VIEWER,
  plan,
  RELEASE_AUG,
  RELEASE_OCT,
  releaseState,
  measuredClosure,
  row,
  requestIds,
  closedRow,
  exceptionClosure,
  Q3,
} from "./impact-read-model-fixtures";
import type { ExpectedImpact } from "./request-impact";
import type { ClosureCorrection, OutcomeException } from "./request-outcome";

describe("Outcome report (#208): Project sections and each Request", () => {
  it("puts each Request under its current Project, Projects A to Z, then No Project", () => {
    const rows = [
      closedRow("a", 1, plan(), 46, [], { projectId: "p2", projectName: "Search" }),
      closedRow("b", 2, plan(), 44, []),
      closedRow("c", 3, plan(), 45, [], { projectId: "p1", projectName: "Onboarding" }),
      closedRow("d", 4, plan(), 47, [], { projectId: "p2", projectName: "Search" }),
    ];
    const { projects } = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: Q3 })!;
    expect(projects.map((section) => [section.projectId, section.name, requestIds(section.requests)])).toEqual([
      ["p1", "Onboarding", [3]],
      ["p2", "Search", [1, 4]],
      [null, "No Project", [2]],
    ]);
  });

  it("shows a measured Request's problem, prediction, actual result and guardrails", () => {
    const guarded: ExpectedImpact = {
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
    } as ExpectedImpact;
    const closure = {
      ...measuredClosure(guarded, RELEASE_AUG, 46),
      guardrails: [{ metric: "Support contact rate", operator: "at_most" as const, limit: 5, unit: "%", actual: 7 }],
    };
    const rows = [
      closedRow("a", 1, guarded, 46, [], {
        problem: "Shoppers abandon checkout at the address step",
        outcomeClosure: closure,
      }),
    ];
    const [entry] = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: Q3 })!.projects[0].requests;
    expect(entry).toMatchObject({
      requestNumber: 1,
      problem: "Shoppers abandon checkout at the address step",
      releaseDate: "2026-08-10",
      journey: "Closed",
    });
    expect(entry.predicted).toMatchObject({ metric: "Conversion rate", baseline: 40, target: 50, predictedChange: 10 });
    expect(entry.outcome).toMatchObject({ kind: "measured", result: { actual: 46, change: 6 } });
    expect(entry.guardrails).toEqual([
      {
        definitionId: null,
        metric: "Support contact rate",
        operator: "at_most",
        limit: 5,
        unit: "%",
        actual: 7,
        held: false,
      },
    ]);
  });

  it("shows a Request still waiting for its result with its prediction, guardrail limits and the date the result is due", () => {
    const guarded: ExpectedImpact = {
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
    } as ExpectedImpact;
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_OCT),
        expectedImpact: guarded,
      }),
    ];
    const [entry] = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW })!.projects[0].requests;
    expect(entry).toMatchObject({ journey: "Measuring", predicted: { metric: "Conversion rate", target: 50 } });
    expect(entry.outcome).toEqual({ kind: "still_due", dueDate: "2026-10-31", dueLabel: "Due in 8 days" });
    expect(entry.guardrails).toEqual([
      {
        definitionId: null,
        metric: "Support contact rate",
        operator: "at_most",
        limit: 5,
        unit: "%",
        actual: null,
        held: null,
      },
    ]);
  });

  it("shows Released operational work with its reason and no prediction", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: null,
        noMeasurableImpactReason: "Design token rename",
      }),
    ];
    const [entry] = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: Q3 })!.projects[0].requests;
    expect(entry).toMatchObject({
      predicted: null,
      outcome: { kind: "operational", reason: "Design token rename" },
      guardrails: [],
    });
  });

  it("lists each Request's Follow-up Requests, whenever they were made", () => {
    const rows = [
      closedRow("a", 1, plan(), 46, []),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER, followUpOf: "a" }),
    ];
    const [entry] = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: Q3 })!.projects[0].requests;
    expect(entry.followUps).toEqual([{ requestId: "b", requestNumber: 2, title: "Request 2" }]);
  });
});

describe("Outcome report (#208): closed without a result and corrections", () => {
  const closedWithout = (
    id: string,
    requestNumber: number,
    exception: OutcomeException,
    over: Partial<ImpactRow> = {},
  ) =>
    row({
      id,
      requestNumber,
      createdBy: MEMBER,
      status: "done",
      releaseState: releaseState(MEMBER, RELEASE_AUG),
      exceptionClosure: exception,
      ...over,
    });

  it("lists Released work closed without a result by reason, Rolled back, Can't be measured, then Other, outside the Project sections", () => {
    const rows = [
      closedWithout("a", 1, exceptionClosure("other", "Superseded by a redesign"), {
        projectId: "p1",
        projectName: "Search",
      }),
      closedWithout("b", 2, exceptionClosure("rolled_back", "Broke checkout on Safari")),
      closedWithout("c", 3, exceptionClosure("cannot_measure", "No event data")),
      closedWithout("d", 4, exceptionClosure("rolled_back", "Slowed the page")),
      closedRow("e", 5, plan(), 46, []),
    ];
    const report = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: Q3 })!;
    expect(
      report.closedWithoutResult.map((group) => [group.reasonCode, group.label, requestIds(group.requests)]),
    ).toEqual([
      ["rolled_back", "Rolled back", [2, 4]],
      ["cannot_measure", "Can’t be measured", [3]],
      ["other", "Other", [1]],
    ]);
    expect(report.closedWithoutResult[2].requests[0]).toMatchObject({
      problem: "Problem 1",
      projectName: "Search",
      reason: "Superseded by a redesign",
      releaseDate: "2026-08-10",
    });
    expect(report.projects.flatMap((section) => requestIds(section.requests))).toEqual([5]);
  });

  it("leaves out a reason no Released work was closed for", () => {
    const rows = [closedWithout("a", 1, exceptionClosure("cannot_measure", "No event data"))];
    expect(
      buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: Q3 })!.closedWithoutResult.map(
        (group) => group.reasonCode,
      ),
    ).toEqual(["cannot_measure"]);
  });

  it("marks a corrected value as corrected, showing the latest Correction for each field", () => {
    const correction = (
      field: ClosureCorrection["field"],
      text: string,
      at: string,
      revision: number,
    ): ClosureCorrection => ({
      operationId: `op-${revision}`,
      fingerprint: "fc",
      actorId: MEMBER,
      at,
      field,
      correction: text,
      reason: "Wrong export",
      revision,
    });
    const rows = [
      closedRow("a", 1, plan(), 46, [], {
        closureCorrections: [
          correction("actual", "47%", "2026-09-12T09:00:00.000Z", 2),
          correction("evidence", "Warehouse query", "2026-09-13T09:00:00.000Z", 3),
          correction("actual", "48%", "2026-09-14T09:00:00.000Z", 4),
        ],
      }),
      closedWithout("b", 2, exceptionClosure("other", "Dropped"), {
        closureCorrections: [correction("reason", "Merged into LAN-9", "2026-09-12T09:00:00.000Z", 2)],
      }),
    ];
    const report = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: Q3 })!;
    const [entry] = report.projects[0].requests;
    expect(entry.corrected).toEqual([
      { field: "actual", label: "Actual result", value: "48%", at: "2026-09-14T09:00:00.000Z" },
      { field: "evidence", label: "Evidence", value: "Warehouse query", at: "2026-09-13T09:00:00.000Z" },
    ]);
    // Text-only Corrections (from before corrected values were recorded) leave the closing value counted.
    expect(entry.outcome).toMatchObject({ kind: "measured", result: { actual: 46, correctedFrom: null } });
    expect(report.closedWithoutResult[0].requests[0]).toMatchObject({
      reason: "Dropped",
      corrected: [{ field: "reason", label: "Reason", value: "Merged into LAN-9" }],
    });
  });
});
