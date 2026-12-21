import { describe, expect, it } from "vitest";
import { buildImpactDashboard } from "./impact-read-model";
import { buildOutcomeReport } from "./impact-read-model-outcome-report";
import {
  NOW,
  ADMIN,
  MEMBER,
  READER,
  ADMIN_VIEWER,
  MEMBER_VIEWER,
  LEADER_VIEWER,
  READER_VIEWER,
  plan,
  RELEASE_AUG,
  RELEASE_OCT,
  releaseFact,
  releaseState,
  measuredClosure,
  row,
  requestIds,
  YEAR_2026,
  totalsOf,
  reportEntries,
} from "./impact-read-model-fixtures";
import type { OutcomeException } from "./request-outcome";
import type { ReleaseFact, ReleaseState } from "./request-release";

/** A release recorded with the value before release, as the release action stores it: in its history entry. */
function recordedState(ownerId: string, release: ReleaseFact, value: number): ReleaseState {
  const input = {
    kind: "release" as const,
    exposureDate: release.exposureDate,
    evidence: release.evidence,
    audienceConfirmed: true as const,
    valueBeforeRelease: { value, unit: "%" },
  };
  return {
    version: 1,
    ownerId,
    release,
    history: [
      {
        operationId: "op-release",
        fingerprint: "fp",
        actorId: ownerId,
        at: "2026-08-10T09:00:00.000Z",
        input,
        previousRelease: null,
        release,
        previousOwnerId: ownerId,
        ownerId,
        revision: 1,
      },
    ],
  };
}

describe("impact read model: viewers", () => {
  // #666 (spec #660): nobody is narrowed to their own Requests.
  it("gives a Viewer their own Requests in My work, and the whole workspace's Outcome report", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: READER }),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER }),
    ];
    const dashboard = buildImpactDashboard(READER_VIEWER, rows, { now: NOW });
    expect(requestIds(dashboard.myWork.requests)).toEqual([1]);
    expect(dashboard.outcomeReport).toEqual(buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).outcomeReport);
  });

  it("gives a member, an admin and a leader who is a member the same report", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        status: "done",
        projectId: "p1",
        projectName: "Onboarding",
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: ADMIN,
        status: "done",
        releaseState: releaseState(ADMIN, RELEASE_OCT),
        projectId: "p1",
        projectName: "Onboarding",
      }),
    ];
    const admin = buildImpactDashboard(ADMIN_VIEWER, rows, { now: NOW, period: YEAR_2026 });
    const member = buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW, period: YEAR_2026 });
    const leader = buildImpactDashboard(LEADER_VIEWER, rows, { now: NOW, period: YEAR_2026 });
    expect(member.outcomeReport).toEqual(admin.outcomeReport);
    expect(leader.outcomeReport).toEqual(member.outcomeReport);
  });

  it("lists in My work the Requests a person requested or picked up, with their role", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: MEMBER, assignedTo: ADMIN }),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER, assignedTo: MEMBER }),
      row({ id: "c", requestNumber: 3, createdBy: ADMIN }),
    ];
    const mine = buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).myWork.requests;
    expect(mine.map((entry) => [entry.requestNumber, entry.role])).toEqual([
      [1, "requester"],
      [2, "both"],
    ]);
    const picked = buildImpactDashboard(ADMIN_VIEWER, rows, { now: NOW }).myWork.requests;
    expect(picked.map((entry) => [entry.requestNumber, entry.role])).toEqual([
      [1, "picker"],
      [3, "requester"],
    ]);
  });

  it("keeps My work the same whatever period the report shows", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
      }),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER, status: "open" }),
    ];
    const august = buildImpactDashboard(MEMBER_VIEWER, rows, {
      now: NOW,
      period: { kind: "month", year: 2026, month: 8 },
    });
    const q1 = buildImpactDashboard(MEMBER_VIEWER, rows, {
      now: NOW,
      period: { kind: "quarter", year: 2026, quarter: 1 },
    });
    expect(requestIds(august.myWork.requests)).toEqual([1, 2]);
    expect(q1.myWork).toEqual(august.myWork);
  });
});

describe("impact read model: measured results", () => {
  it("shows baseline, actual, change, predicted change and window, with percentages in percentage points", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
      }),
    ];
    const lines = totalsOf(rows);
    expect(lines).toHaveLength(1);
    const [line] = lines;
    expect(line).toMatchObject({
      metric: "Conversion rate",
      unit: "%",
      window: "30 days after release",
      changeUnit: "percentage points",
      summed: null,
    });
    expect(line.results[0]).toMatchObject({
      requestNumber: 1,
      baselineState: "known",
      baseline: 40,
      actual: 46,
      change: 6,
      predictedTarget: 50,
      predictedChange: 10,
      releaseDate: "2026-08-10",
    });
  });

  it("groups results by release date: a quarter and a year include a release, and the next quarter has none", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_OCT),
      }),
    ];
    expect(totalsOf(rows, { kind: "quarter", year: 2026, quarter: 3 })).toHaveLength(1);
    expect(totalsOf(rows, { kind: "quarter", year: 2026, quarter: 4 })).toEqual([]);
    expect(totalsOf(rows, YEAR_2026)).toHaveLength(1);
  });

  it("puts a release on 30 June in Q2 and on 1 July in Q3", () => {
    const june = releaseFact("2026-06-30", "2026-07-30");
    const july = releaseFact("2026-07-01", "2026-07-31");
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, june),
        outcomeClosure: measuredClosure(plan(), june, 46),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, july),
        outcomeClosure: measuredClosure(plan(), july, 44),
      }),
    ];
    expect(
      totalsOf(rows, { kind: "quarter", year: 2026, quarter: 2 })[0].results.map((result) => result.requestNumber),
    ).toEqual([1]);
    expect(
      totalsOf(rows, { kind: "quarter", year: 2026, quarter: 3 })[0].results.map((result) => result.requestNumber),
    ).toEqual([2]);
  });

  it("keeps a Request with a predicted result but nothing measured out of every total", () => {
    const rows = [row({ id: "a", requestNumber: 1, createdBy: MEMBER, status: "open" })];
    expect(totalsOf(rows)).toEqual([]);
  });
});

describe("impact read model: still due, closed without result and operational work", () => {
  it("shows a still-due result by its due date, not in any line", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_OCT),
      }),
    ];
    expect(totalsOf(rows)).toEqual([]);
    expect(reportEntries(rows).map((entry) => entry.outcome)).toEqual([
      { kind: "still_due", dueDate: "2026-10-31", dueLabel: "Due in 8 days" },
    ]);
    expect(buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).myWork.requests[0].stillDue).toMatchObject({
      dueDate: "2026-10-31",
    });
  });

  it("lists a Request closed without a result with its reason, outside every total", () => {
    const exception: OutcomeException = {
      version: 1,
      kind: "exception",
      reasonCode: "cannot_measure",
      reason: "No event data for this release",
      actorId: MEMBER,
      ownerId: MEMBER,
      closedAt: "2026-09-10T09:00:00.000Z",
      operationId: "op-x",
      fingerprint: "fp",
      release: RELEASE_AUG,
      revision: 1,
    };
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        exceptionClosure: exception,
      }),
    ];
    const report = buildOutcomeReport(MEMBER_VIEWER, rows, { now: NOW, period: YEAR_2026 });
    expect(report.totals).toEqual([]);
    expect(report.closedWithoutResult).toMatchObject([
      { reasonCode: "cannot_measure", requests: [{ requestNumber: 1, reason: "No event data for this release" }] },
    ]);
    expect(
      buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).myWork.requests[0].closedWithoutResult,
    ).toMatchObject({ reason: "No event data for this release" });
  });

  it("shows operational work with its reason, outside every total", () => {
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
    expect(totalsOf(rows)).toEqual([]);
    expect(reportEntries(rows).map((entry) => entry.outcome)).toEqual([
      { kind: "operational", reason: "Design token rename" },
    ]);
    expect(buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).myWork.requests[0].operationalReason).toBe(
      "Design token rename",
    );
  });

  it("keeps a Request with no release date out of every period, whether it is Done or still open", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: MEMBER, status: "done", releaseState: null }),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER, status: "open", releaseState: null }),
      row({
        id: "c",
        requestNumber: 3,
        createdBy: MEMBER,
        status: "in_progress",
        releaseState: null,
        expectedImpact: null,
        noMeasurableImpactReason: "Design token rename",
      }),
      row({
        id: "d",
        requestNumber: 4,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
      }),
    ];
    expect(reportEntries(rows, YEAR_2026).map((entry) => entry.requestNumber)).toEqual([4]);
    expect(reportEntries(rows, { kind: "year", year: 2025 })).toEqual([]);
    expect(totalsOf(rows)).toEqual([]);
  });
});

describe("impact read model: value before release (#151 decision 3)", () => {
  it("measures change from the value recorded before release, and keeps the planned baseline visible", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: recordedState(MEMBER, RELEASE_AUG, 42),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
      }),
    ];
    const [result] = totalsOf(rows)[0].results;
    expect(result).toMatchObject({
      baselineState: "known",
      baseline: 42,
      baselineSource: "release",
      plannedBaseline: 40,
      actual: 46,
      change: 4,
      predictedChange: 10,
    });
  });

  it("falls back to the planning baseline for a release recorded before this change, and says so", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
      }),
    ];
    const [result] = totalsOf(rows)[0].results;
    expect(result).toMatchObject({
      baseline: 40,
      baselineSource: "planning",
      plannedBaseline: 40,
      actual: 46,
      change: 6,
    });
  });

  it("gives a new capability no change and no baseline, whatever the release recorded", () => {
    const newCapability = plan({ current: null, target: 25, noBaseline: true });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: recordedState(MEMBER, RELEASE_AUG, 42),
        outcomeClosure: measuredClosure(newCapability, RELEASE_AUG, 20),
      }),
    ];
    const [result] = totalsOf(rows)[0].results;
    expect(result).toMatchObject({
      baselineState: "new_capability",
      baseline: null,
      baselineSource: null,
      change: null,
      plannedBaseline: null,
    });
  });
});
