import { describe, expect, it } from "vitest";
import { buildOutcomeReport } from "./impact-read-model-outcome-report";
import {
  NOW,
  ADMIN,
  MEMBER,
  ADMIN_VIEWER,
  plan,
  RELEASE_AUG,
  RELEASE_OCT,
  releaseState,
  measuredClosure,
  row,
  requestIds,
  YEAR_2026,
  totalsOf,
} from "./impact-read-model-fixtures";
import type { ClosureCorrection } from "./request-outcome";

describe("impact read model: corrections, shared results and projects", () => {
  it("shows a Correction beside its original result, which stays as recorded", () => {
    const correction: ClosureCorrection = {
      operationId: "op-c",
      fingerprint: "fc",
      actorId: MEMBER,
      at: "2026-09-12T09:00:00.000Z",
      field: "evidence",
      correction: "Re-checked against the warehouse",
      reason: "Wrong source",
      revision: 2,
    };
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
        closureCorrections: [correction],
      }),
    ];
    const [line] = totalsOf(rows);
    expect(line.results[0].actual).toBe(46);
    expect(line.results[0].corrections).toMatchObject([
      { field: "evidence", correction: "Re-checked against the warehouse", reason: "Wrong source" },
    ]);
  });

  it("counts a shared result once and lists every related Request", () => {
    const observation = { observedFrom: "2026-08-10", observedTo: "2026-09-09", evidence: "Shared dashboard export" };
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46, observation),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: ADMIN,
        status: "done",
        releaseState: releaseState(ADMIN, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46, observation),
      }),
    ];
    const [line] = totalsOf(rows);
    expect(line.count).toBe(1);
    expect(line.results).toHaveLength(1);
    expect(line.results[0].requests.map((request) => request.requestNumber)).toEqual([1, 2]);
  });

  it("shows a Project's still-due work under its Project, and leaves unreleased work out", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: MEMBER, projectId: "p1", projectName: "Search", status: "open" }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        projectId: "p1",
        projectName: "Search",
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_OCT),
      }),
    ];
    const report = buildOutcomeReport(ADMIN_VIEWER, rows, { now: NOW, period: YEAR_2026 })!;
    expect(report.projects.map((section) => [section.name, requestIds(section.requests)])).toEqual([["Search", [2]]]);
    expect(report.totals).toEqual([]);
    expect(report.atAGlance).toMatchObject({ shipped: 1, stillDue: 1, measured: 0 });
  });

  it("gives a new capability its target only, and never a change", () => {
    const newCapability = plan({ current: null, target: 25, noBaseline: true });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: newCapability,
        outcomeClosure: measuredClosure(newCapability, RELEASE_AUG, 20),
      }),
    ];
    const [line] = totalsOf(rows);
    expect(line.results[0]).toMatchObject({
      baselineState: "new_capability",
      baseline: null,
      actual: 20,
      change: null,
      predictedTarget: 25,
      predictedChange: null,
    });
  });

  it("shows an unknown baseline as unknown, never as zero", () => {
    const unknown = plan({ current: null, target: 50 });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: unknown,
        outcomeClosure: measuredClosure(unknown, RELEASE_AUG, 46),
      }),
    ];
    const [line] = totalsOf(rows);
    expect(line.results[0]).toMatchObject({
      baselineState: "unknown",
      baseline: null,
      actual: 46,
      change: null,
      predictedChange: null,
    });
  });

  it("gives two metrics two lines, with a total only for a count", () => {
    const adoption = plan({ key: "adoption", unit: "count", current: 100, target: 150 });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        projectId: "p1",
        projectName: "Search",
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        projectId: "p1",
        projectName: "Search",
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: adoption,
        outcomeClosure: measuredClosure(adoption, RELEASE_AUG, 130, { evidence: "Adoption export" }),
      }),
    ];
    const lines = totalsOf(rows);
    expect(lines).toHaveLength(2);
    expect(lines.find((line) => line.unit === "count")!).toMatchObject({
      metric: "Users who adopted",
      summed: { count: 1, change: 30 },
    });
    expect(lines.find((line) => line.unit === "%")!.summed).toBeNull();
  });
});

describe("impact read model: totals rule", () => {
  it("without a definition, sums counts only when saved name, unit, audience and window match exactly, and never sums percentages", () => {
    const adoption = plan({ key: "adoption", unit: "count", current: 100, target: 150 });
    const newAudience = plan({ key: "adoption", unit: "count", current: 100, target: 150, audience: "new" });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: adoption,
        outcomeClosure: measuredClosure(adoption, RELEASE_AUG, 130, { evidence: "e1" }),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: adoption,
        outcomeClosure: measuredClosure(adoption, RELEASE_AUG, 120, { evidence: "e2" }),
      }),
      row({
        id: "c",
        requestNumber: 3,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: newAudience,
        outcomeClosure: measuredClosure(newAudience, RELEASE_AUG, 110, { evidence: "e3" }),
      }),
      row({
        id: "d",
        requestNumber: 4,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 46, { evidence: "e4" }),
      }),
      row({
        id: "e",
        requestNumber: 5,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        outcomeClosure: measuredClosure(plan(), RELEASE_AUG, 44, { evidence: "e5" }),
      }),
    ];
    const lines = totalsOf(rows);
    const adoptionLine = lines.find((line) => line.metric === "Users who adopted" && line.audience === "All users")!;
    expect(adoptionLine.summed).toEqual({ count: 2, change: 50 });
    expect(lines.find((line) => line.audience === "New users")!.summed).toEqual({ count: 1, change: 10 });
    const percent = lines.find((line) => line.unit === "%")!;
    expect(percent.count).toBe(2);
    expect(percent.summed).toBeNull();
  });

  it("counts Verified results as good or bad and never sums them", () => {
    const check = plan({ key: "check", unit: "count", current: null, target: null });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: check,
        outcomeClosure: measuredClosure(check, RELEASE_AUG, 0, { passed: true, evidence: "p1" }),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: check,
        outcomeClosure: measuredClosure(check, RELEASE_AUG, 0, { passed: false, evidence: "p2" }),
      }),
    ];
    const [line] = totalsOf(rows);
    expect(line.verdicts).toEqual({ good: 1, bad: 1 });
    expect(line.summed).toBeNull();
    expect(line.results.map((result) => result.verdict)).toEqual(["good", "bad"]);
  });

  it("shows a quarter's still-due work with no zero total", () => {
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_OCT),
      }),
    ];
    const report = buildOutcomeReport(ADMIN_VIEWER, rows, {
      now: NOW,
      period: { kind: "quarter", year: 2026, quarter: 4 },
    })!;
    expect(report.totals).toEqual([]);
    expect(report.atAGlance.stillDue).toBe(1);
  });
});

describe("impact read model: unknown changes and other units (#151 review)", () => {
  it("shows no change total on a line when any result on it has an unknown baseline, and keeps the count", () => {
    const adoption = plan({ key: "adoption", unit: "count", current: 100, target: 150 });
    const unknown = plan({ key: "adoption", unit: "count", current: null, target: 150 });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: adoption,
        outcomeClosure: measuredClosure(adoption, RELEASE_AUG, 130, { evidence: "u1" }),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: unknown,
        outcomeClosure: measuredClosure(unknown, RELEASE_AUG, 120, { evidence: "u2" }),
      }),
    ];
    const [line] = totalsOf(rows);
    expect(line.count).toBe(2);
    expect(line.summed).toEqual({ count: 2, change: null });
  });

  it("sums a non-percentage unit that matches exactly, such as seconds", () => {
    const seconds = plan({ unit: "seconds", current: 40, target: 30 });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: seconds,
        outcomeClosure: measuredClosure(seconds, RELEASE_AUG, 35, { evidence: "s1" }),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: seconds,
        outcomeClosure: measuredClosure(seconds, RELEASE_AUG, 30, { evidence: "s2" }),
      }),
    ];
    const [line] = totalsOf(rows);
    expect(line.unit).toBe("seconds");
    expect(line.summed).toEqual({ count: 2, change: -15 });
  });
});
