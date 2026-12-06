import { describe, expect, it } from "vitest";
import { journeyActions, journeyStatus, type JourneyViewer } from "@/lib/request-journey";
import type { ReleaseState } from "@/lib/request-release";
import { momentDay } from "@/lib/dates";
import {
  timelineSteps,
  type JourneyLine as Line,
  type OutlineInput,
  type OutlineLine,
  type TimelineInput,
  type TimelineStep,
} from "./request-timeline-model";
import { journeyOutline } from "./request-timeline-model-outline";
import {
  ANA,
  DEV,
  GUEST,
  NOW,
  actionsOf,
  input,
  moreOf,
  release,
  releaseState,
  step,
  type Facts,
} from "./request-timeline-model-fixtures";

// #295: what the Journey draws from the Request alone, before its reads arrive. Words the Request
// already holds are shown; null holds the place of a line the reads fill in, so nothing below moves when they land.
function outline(
  facts: Facts,
  reader: { isGuest?: boolean; readOnly?: boolean; viewer?: JourneyViewer } = {},
): OutlineInput {
  const saved = {
    status: facts.status,
    releaseState: facts.releaseState ?? null,
    outcomeClosure: facts.outcomeClosure ?? null,
    exceptionClosure: facts.exceptionClosure ?? null,
    createdBy: "ana",
    takenOnBy: null,
    noMeasurableImpactReason: facts.noMeasurableImpactReason ?? null,
  };
  return {
    journey: journeyStatus(saved),
    workStatus: facts.status,
    isGuest: reader.isGuest ?? false,
    readOnly: reader.readOnly ?? false,
    // The reader's actions from the same rules as the read journey; only the Requester's name is a stand-in.
    actions: journeyActions(saved, reader.viewer ?? ANA, { requesterName: "Ana", requesterActive: true }, NOW),
    hasAgreedResult: !facts.noMeasurableImpactReason,
    noMeasurableImpact: Boolean(facts.noMeasurableImpactReason),
    requestedBy: "Ana",
    requestedAt: "2026-10-01T10:00:00Z",
    assigneeName: facts.status === "open" ? null : "Dev",
    audience: "All shoppers",
    releaseState: saved.releaseState,
    closure: (facts.outcomeClosure ?? facts.exceptionClosure ?? null) as OutlineInput["closure"],
    now: NOW,
  };
}
const outlineStep = (input: OutlineInput, status: TimelineStep["status"]) =>
  journeyOutline(input).steps.find((s) => s.status === status)!;
const heldActions = (input: OutlineInput, status: TimelineStep["status"]) => actionsOf(outlineStep(input, status));
/** An outline's lines as read in UTC: a Journey line's moments as their day there, held lines still null. */
const read = (lines: OutlineLine[]) =>
  lines.map((line) =>
    Array.isArray(line)
      ? (line as Line)
          .map((part) => (typeof part === "string" ? part : momentDay(part.at, { now: NOW, timeZone: "UTC" })))
          .join("")
      : line,
  );

// #309: a Request whose Goal is No measurable impact has no release to record. Its Done step says so beside Record
// release, and its Requester's one main button is Close without a result.
describe("No measurable impact", () => {
  const DONE_AT = "2026-10-25T11:50:00Z";
  const operational = { status: "done" as const, noMeasurableImpactReason: "Renames a settings label." };
  const done = (viewer: JourneyViewer, more: Partial<TimelineInput> = {}) =>
    step(
      timelineSteps(input(operational, viewer, { doneAt: DONE_AT, clock: new Date("2026-10-25T12:00:00Z"), ...more })),
      "done",
    );
  const noRelease = "Record release: This Request has no measurable impact, so there’s no release to record.";

  it("refuses Record release on Done with its reason, and fills Close without a result for the Requester", () => {
    const step = done(ANA);
    expect(step.actions.map((a) => [a.available ? a.label : `${a.label}: ${a.reason}`, a.emphasis])).toEqual([
      ["Close without a result", "primary"],
      [noRelease, "secondary"],
      ["Reopen", "secondary"],
    ]);
    expect(step.next).toBe("The Requester closes this Request without a result.");
  });

  it("tells everyone else who closes it, and still offers Reopen to whoever may move the work", () => {
    expect(actionsOf(done(DEV))).toEqual([
      "Close without a result: Only the Requester, Ana, can close this.",
      noRelease,
      "Reopen",
    ]);
    expect(actionsOf(done({ id: "dev", role: "member", active: false }))).not.toContain("Reopen");
    expect(done(GUEST).actions).toEqual([]);
  });

  it("draws the same Done step in the outline", () => {
    const held = outlineStep(outline(operational), "done");
    expect(actionsOf(held)).toEqual(["Close without a result", noRelease]);
    expect(held.actions[0].emphasis).toBe("primary");
    expect(held.after).toEqual(["The Requester closes this Request without a result."]);
  });
});

describe("Journey outline", () => {
  it("draws an Open Request's five steps, who asked and when, its reviewers, and what is next", () => {
    const { steps } = journeyOutline(outline({ status: "open" }));
    expect(steps.map((s) => [s.label, s.state])).toEqual([
      ["Open", "current"],
      ["In progress", "upcoming"],
      ["Done", "upcoming"],
      ["Measuring", "upcoming"],
      ["Closed", "upcoming"],
    ]);
    expect(steps[0]).toMatchObject({
      reviews: true,
      after: ["Waiting for someone to pick this up. Reviews are optional and never block pickup."],
      actions: [],
    });
    // The moment stays a moment, so the outline shows it as the read journey will (LocalTime, #261).
    expect(read(steps[0].happened)).toEqual(["Requested by Ana on 1 Oct."]);
    expect(steps.slice(1).every((s) => !s.happened.length && !s.reviews && !s.after.length && !s.actions.length)).toBe(
      true,
    );
  });

  it("holds the pickup line and the step's buttons for work in progress, and says who is working on it", () => {
    const steps = journeyOutline(outline({ status: "in_progress" })).steps;
    expect(steps[0]).toMatchObject({ state: "finished", reviews: true, after: [], actions: [] });
    expect(read(steps[0].happened)).toEqual(["Requested by Ana on 1 Oct."]);
    expect(steps[1]).toMatchObject({
      state: "current",
      happened: [null],
      after: ["Dev is working on this. Mark Done when the work is finished."],
    });
    // The reader's buttons, as the read journey will show them; handover shows only when available.
    expect(actionsOf(steps[1])).toEqual(["Close without a result"]);
  });

  it("holds a refused button with its reason for a teammate who isn't the Requester", () => {
    expect(heldActions(outline({ status: "in_progress" }, { viewer: DEV }), "in_progress")).toEqual([
      "Close without a result: Only the Requester, Ana, can close this.",
    ]);
  });

  it("holds no buttons for a Guest or a Viewer, who are offered none", () => {
    expect(outlineStep(outline({ status: "in_progress" }, { isGuest: true }), "in_progress").actions).toEqual([]);
    expect(outlineStep(outline({ status: "in_progress" }, { readOnly: true }), "in_progress").actions).toEqual([]);
  });

  it("holds the Done date and the release buttons at Done, and names the audience to release to", () => {
    expect(heldActions(outline({ status: "done" }), "done")).toEqual(["Record release", "Close without a result"]);
    expect(outlineStep(outline({ status: "done" }), "done")).toMatchObject({
      state: "current",
      happened: [null],
      after: ["Record the release once the work reaches All shoppers. Anyone working on this Request can record it."],
    });
  });

  it("shows a release's saved evidence and fixed window, and holds who recorded it, the countdown and the Requester", () => {
    const fixed = { ...release, windowKind: "fixed" as const, startDate: "2026-10-22", dueDate: "2026-11-05" };
    expect(outlineStep(outline({ status: "done", releaseState: releaseState(fixed) }), "measuring")).toMatchObject({
      state: "current",
      happened: [null],
      after: [
        "Evidence: Feature flag at 100%",
        "Agreed fixed window: 22 Oct to 5 Nov. Release timing does not move these dates.",
        "The due date does not close this Request automatically.",
        null,
        null,
      ],
    });
    expect(heldActions(outline({ status: "done", releaseState: releaseState(fixed) }), "measuring")).toEqual([
      "Close Request: Opens on 5 Nov.",
    ]);
    expect(moreOf(outlineStep(outline({ status: "done", releaseState: releaseState(fixed) }), "measuring"))).toEqual([
      "Close without a result",
      "Correct release",
      "Create follow-up Request",
      "Void incorrect release (set apart)",
    ]);
    const done = outlineStep(outline({ status: "done", releaseState: releaseState(release) }), "done");
    expect(done).toMatchObject({ state: "finished", happened: [null], after: [], actions: [] });
  });

  it("holds the value before release when one was recorded", () => {
    const state = releaseState(release);
    const withValue: ReleaseState = {
      ...state,
      history: state.history.map((e) => ({
        ...e,
        input: { ...e.input, valueBeforeRelease: { value: 40, unit: "%" } },
      })) as ReleaseState["history"],
    };
    expect(outlineStep(outline({ status: "done", releaseState: withValue }), "measuring").after).toEqual([
      "Evidence: Feature flag at 100%",
      null,
      "The due date does not close this Request automatically.",
      null,
      null,
    ]);
  });

  it("shows why a Request closed without a result and what was learned, and holds who closed it", () => {
    const closure = {
      kind: "exception" as const,
      reasonCode: "rolled_back" as const,
      reason: "Broke Safari checkout",
      learned: "Test Safari first",
      actorId: "ana",
      closedAt: "2026-10-22T08:00:00Z",
      release: null,
    };
    const steps = journeyOutline(outline({ status: "in_progress", exceptionClosure: closure })).steps;
    expect(steps.map((s) => [s.label, s.state])).toEqual([
      ["Open", "finished"],
      ["In progress", "finished"],
      ["Done", "skipped"],
      ["Measuring", "skipped"],
      ["Closed without a result", "current"],
    ]);
    expect(steps[1]).toMatchObject({ happened: [null], after: [], actions: [] });
    expect(steps[2]).toMatchObject({ happened: [], after: [], actions: [] });
    expect(steps[4]).toMatchObject({
      happened: ["Closed without a result at In progress: Rolled back.", null],
      after: ["Broke Safari checkout", "What we learned: Test Safari first", "Closed Requests can’t be reopened."],
    });
    expect(actionsOf(steps[4])).toEqual(["Add correction"]);
  });

  it("shows a measured close's evidence and observation dates, and holds who closed it and the results against the prediction", () => {
    const guardrail = { metric: "Refunds", operator: "lte", limit: 2, unit: "%", actual: 1 };
    const closure = {
      kind: "measured" as const,
      actorId: "ana",
      closedAt: "2026-10-29T08:00:00Z",
      release,
      primary: { kind: "numeric", actual: 46, unit: "%" },
      guardrails: [guardrail],
      evidence: "Dashboard export",
      observedFrom: "2026-10-21",
      observedTo: "2026-10-28",
    };
    const steps = journeyOutline(
      outline({
        status: "done",
        releaseState: releaseState(release),
        outcomeClosure: closure as unknown as TimelineInput["closure"],
      }),
    ).steps;
    expect(steps[3]).toMatchObject({
      state: "finished",
      happened: [null],
      after: ["Evidence: Feature flag at 100%"],
      actions: [],
    });
    expect(steps[4]).toMatchObject({
      label: "Closed",
      state: "current",
      happened: [null],
      after: [
        null,
        null,
        null,
        "Evidence: Dashboard export",
        "Observed 21 Oct to 28 Oct.",
        "Closed Requests can’t be reopened.",
      ],
    });
    expect(actionsOf(steps[4])).toEqual(["Add correction", "Create follow-up Request"]);
  });

  it("holds the release history line once a release was recorded", () => {
    expect(journeyOutline(outline({ status: "done", releaseState: releaseState(release) })).history).toBe(true);
    expect(journeyOutline(outline({ status: "done" })).history).toBe(false);
  });
});
