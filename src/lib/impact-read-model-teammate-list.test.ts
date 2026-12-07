import { describe, expect, it } from "vitest";
import { buildImpactDashboard, buildTeammateWork, teammateIdsOf } from "./impact-read-model";
import {
  NOW,
  ADMIN,
  MEMBER,
  GUEST,
  ADMIN_VIEWER,
  MEMBER_VIEWER,
  LEADER_VIEWER,
  GUEST_VIEWER,
  plan,
  RELEASE_AUG,
  RELEASE_OCT,
  releaseState,
  measuredClosure,
  row,
  keysOf,
  requestIds,
  YEAR_2026,
} from "./impact-read-model-fixtures";
import type { ClosureCorrection, OutcomeClosure, OutcomeException } from "./request-outcome";

describe("impact read model: the order of My work and a teammate's list (#283)", () => {
  const closedAt = (closure: OutcomeClosure, at: string, learned?: string): OutcomeClosure => ({
    ...closure,
    closedAt: at,
    learned,
  });
  const exception = (at: string, learned?: string): OutcomeException => ({
    version: 1,
    kind: "exception",
    reasonCode: "cannot_measure",
    reason: "No event data",
    actorId: MEMBER,
    ownerId: MEMBER,
    closedAt: at,
    operationId: `op-${at}`,
    fingerprint: "fp",
    release: RELEASE_AUG,
    revision: 1,
    learned,
  });
  const closed = (id: string, requestNumber: number, at: string, learned?: string) =>
    row({
      id,
      requestNumber,
      createdBy: MEMBER,
      status: "done",
      releaseState: releaseState(MEMBER, RELEASE_AUG),
      outcomeClosure: closedAt(measuredClosure(plan(), RELEASE_AUG, 46), at, learned),
    });
  const rows = [
    row({ id: "open-1", requestNumber: 1, createdBy: MEMBER }),
    closed("closed-sep", 2, "2026-09-10T09:00:00.000Z", "Shoppers trust a saved card"),
    row({
      id: "measuring",
      requestNumber: 3,
      createdBy: MEMBER,
      status: "done",
      releaseState: releaseState(MEMBER, RELEASE_OCT),
    }),
    row({
      id: "without",
      requestNumber: 4,
      createdBy: MEMBER,
      status: "done",
      releaseState: releaseState(MEMBER, RELEASE_AUG),
      exceptionClosure: exception("2026-10-02T09:00:00.000Z", "Tracking broke in the release"),
    }),
    closed("closed-oct", 5, "2026-10-12T09:00:00.000Z"),
    row({ id: "open-6", requestNumber: 6, createdBy: MEMBER, assignedTo: MEMBER, status: "in_progress" }),
  ];

  it("puts closed results first, newest closing first, then the open Requests in number order", () => {
    const mine = buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).myWork.requests;
    expect(requestIds(mine)).toEqual([5, 4, 2, 1, 3, 6]);
  });

  it("gives each closed result its What we learned, and the open Requests none", () => {
    const mine = buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).myWork.requests;
    expect(mine.map((entry) => [entry.requestNumber, entry.learned?.text ?? null])).toEqual([
      [5, null],
      [4, "Tracking broke in the release"],
      [2, "Shoppers trust a saved card"],
      [1, null],
      [3, null],
      [6, null],
    ]);
  });

  it("reads What we learned at its latest Correction, marked corrected", () => {
    const correction: ClosureCorrection = {
      operationId: "op-c",
      fingerprint: "fp",
      actorId: MEMBER,
      at: "2026-10-20T09:00:00.000Z",
      field: "learned",
      correction: "Shoppers trust a saved card on mobile",
      reason: "Typo",
      revision: 2,
    };
    const corrected = [{ ...rows[1], closureCorrections: [correction] }];
    expect(buildImpactDashboard(MEMBER_VIEWER, corrected, { now: NOW }).myWork.requests[0].learned).toEqual({
      text: "Shoppers trust a saved card on mobile",
      corrected: true,
    });
  });

  it("orders a teammate's list the same way", () => {
    expect(requestIds(buildTeammateWork(ADMIN_VIEWER, rows, MEMBER, { now: NOW })!)).toEqual([5, 4, 2, 1, 3, 6]);
  });

  it("breaks a tie in closing time by Request number", () => {
    const tied = [closed("b", 8, "2026-09-10T09:00:00.000Z"), closed("a", 7, "2026-09-10T09:00:00.000Z")];
    expect(requestIds(buildImpactDashboard(MEMBER_VIEWER, tied, { now: NOW }).myWork.requests)).toEqual([7, 8]);
  });
});

describe("impact read model: follow-up Requests (#151 review, US7)", () => {
  it("lists on each Request the follow-up Requests linked to it", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: MEMBER }),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER, followUpOf: "a" }),
    ];
    const mine = buildImpactDashboard(MEMBER_VIEWER, rows, { now: NOW }).myWork.requests;
    expect(mine.find((entry) => entry.requestNumber === 1)!.followUps).toEqual([
      { requestId: "b", requestNumber: 2, title: "Request 2" },
    ]);
    expect(mine.find((entry) => entry.requestNumber === 2)!.followUps).toEqual([]);
  });

  it("never lists a follow-up a guest cannot see", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: GUEST }),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER, followUpOf: "a" }),
    ];
    expect(buildImpactDashboard(GUEST_VIEWER, rows, { now: NOW }).myWork.requests[0].followUps).toEqual([]);
  });
});

describe("impact read model: output rules", () => {
  it("never produces a per-person total, average, score or ranking", () => {
    const adoption = plan({ key: "adoption", unit: "count", current: 100, target: 150 });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        assignedTo: ADMIN,
        projectId: "p1",
        projectName: "Search",
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: adoption,
        outcomeClosure: measuredClosure(adoption, RELEASE_AUG, 130),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: ADMIN,
        status: "done",
        releaseState: releaseState(ADMIN, RELEASE_OCT),
      }),
      row({ id: "c", requestNumber: 3, createdBy: ADMIN, noMeasurableImpactReason: "Ops", expectedImpact: null }),
    ];
    for (const who of [ADMIN_VIEWER, MEMBER_VIEWER, GUEST_VIEWER]) {
      const dashboard = buildImpactDashboard(who, rows, { now: NOW, period: YEAR_2026 });
      // The report's own totals are the workspace's, by Metric definition; nothing anywhere is totalled by person.
      expect(keysOf(dashboard.myWork).filter((key) => /total|average|score|rank|mean/i.test(key))).toEqual([]);
      expect(
        keysOf(dashboard.outcomeReport).filter((key) =>
          /average|score|rank|mean|person|people|createdBy|assignedTo/i.test(key),
        ),
      ).toEqual([]);
    }
  });
});

describe("impact read model: a teammate's list (#155, spec story 12)", () => {
  it("lists the Requests a teammate requested or picked up, with their role, for a non-guest viewer", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: MEMBER, assignedTo: ADMIN }),
      row({ id: "b", requestNumber: 2, createdBy: MEMBER, assignedTo: MEMBER }),
      row({ id: "c", requestNumber: 3, createdBy: ADMIN }),
    ];
    const theirs = buildTeammateWork(ADMIN_VIEWER, rows, MEMBER, { now: NOW });
    expect(theirs?.map((entry) => [entry.requestNumber, entry.role])).toEqual([
      [1, "requester"],
      [2, "both"],
    ]);
    const seenByLeader = buildTeammateWork(LEADER_VIEWER, rows, ADMIN, { now: NOW });
    expect(seenByLeader?.map((entry) => [entry.requestNumber, entry.role])).toEqual([
      [1, "picker"],
      [3, "requester"],
    ]);
  });

  it("shows a teammate's results in the same entry shape as My work, with no totals, averages, scores or rankings", () => {
    const adoption = plan({ key: "adoption", unit: "count", current: 100, target: 150 });
    const rows = [
      row({
        id: "a",
        requestNumber: 1,
        createdBy: MEMBER,
        assignedTo: ADMIN,
        projectId: "p1",
        projectName: "Search",
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_AUG),
        expectedImpact: adoption,
        outcomeClosure: measuredClosure(adoption, RELEASE_AUG, 130),
      }),
      row({
        id: "b",
        requestNumber: 2,
        createdBy: MEMBER,
        status: "done",
        releaseState: releaseState(MEMBER, RELEASE_OCT),
      }),
    ];
    const theirs = buildTeammateWork(MEMBER_VIEWER, rows, ADMIN, { now: NOW })!;
    expect(theirs[0].result).toMatchObject({ actual: 130, predictedTarget: 150, window: "30 days after release" });
    expect(keysOf(theirs).filter((key) => /total|average|score|rank|mean|count/i.test(key))).toEqual([]);
  });

  it("gives a guest no teammate list, and hides other people's Requests from a guest who asks for one", () => {
    const rows = [row({ id: "a", requestNumber: 1, createdBy: MEMBER, assignedTo: GUEST })];
    expect(buildTeammateWork(GUEST_VIEWER, rows, MEMBER, { now: NOW })).toBeNull();
  });

  it("lists the teammates a non-guest can open: everyone who requested or picked up a visible Request, not the viewer", () => {
    const rows = [
      row({ id: "a", requestNumber: 1, createdBy: MEMBER, assignedTo: ADMIN }),
      row({ id: "b", requestNumber: 2, createdBy: ADMIN, assignedTo: "user_picker" }),
      row({ id: "c", requestNumber: 3, createdBy: "user_elsewhere", orgId: "org_other", assignedTo: "user_outsider" }),
    ];
    expect(teammateIdsOf(ADMIN_VIEWER, rows)).toEqual([MEMBER, "user_picker"]);
    expect(teammateIdsOf(MEMBER_VIEWER, rows)).toEqual([ADMIN, "user_picker"]);
  });

  it("gives a guest no list of teammates", () => {
    const rows = [row({ id: "a", requestNumber: 1, createdBy: MEMBER, assignedTo: GUEST })];
    expect(teammateIdsOf(GUEST_VIEWER, rows)).toBeNull();
  });

  it("keeps a teammate's list inside the viewer's workspace", () => {
    const rows = [row({ id: "a", requestNumber: 1, createdBy: MEMBER, orgId: "org_other" })];
    expect(buildTeammateWork(MEMBER_VIEWER, rows, MEMBER, { now: NOW })).toEqual([]);
  });
});
