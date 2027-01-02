import { describe, expect, it } from "vitest";
import { journeyStatus, type JourneyViewer } from "@/lib/request-journey";
import type { RequestStatus } from "@/lib/request-lifecycle";
import { reopenEndsAt } from "@/lib/reopen-window";
import { currentStep, liveJourney, type StepInput } from "./request-timeline-model";
import { ANA, DEV, actionsOf, input, release, releaseState, type Facts } from "./request-timeline-model-fixtures";

// B32, Reopen (#241 d2): the Done step's way back to In progress, for 15 minutes from the saved Done time, offered to
// whoever may record the release (the server's undo rule: an active Member or Admin), and never once a release is
// recorded. Since #721 it is one of the step's plain buttons after the Activity stream.
describe("Reopen", () => {
  const DONE_AT = "2026-10-25T11:50:00Z";
  const at = (iso: string) => ({ doneAt: DONE_AT, clock: new Date(iso) });
  const done = (viewer: JourneyViewer, more: Partial<StepInput>) =>
    currentStep(input({ status: "done" }, viewer, more));

  it("B32: offers Reopen on Done for 15 minutes after Mark Done, beside Record release", () => {
    expect(actionsOf(done(DEV, at("2026-10-25T12:04:59Z")))).toEqual(["Record release", "Reopen"]);
    expect(actionsOf(done(DEV, at("2026-10-25T12:05:00Z")))).toEqual(["Record release"]);
    expect(reopenEndsAt(DONE_AT)).toBe(Date.parse("2026-10-25T12:05:00Z"));
  });

  it("counts from the Done time only: a Done Request with no saved Done time offers none", () => {
    expect(actionsOf(done(ANA, { doneAt: null, clock: new Date(DONE_AT) }))).not.toContain("Reopen");
  });

  it("isn't offered to a Viewer or a former member, nor once the release is recorded or the Request closed", () => {
    expect(done({ id: "ana", role: "viewer", active: false }, { ...at(DONE_AT), readOnly: true }).actions).toEqual([]);
    expect(actionsOf(done({ id: "dev", role: "member", active: false }, at(DONE_AT)))).not.toContain("Reopen");
    const released = currentStep(input({ status: "done", releaseState: releaseState(release) }, DEV, at(DONE_AT)));
    expect([...released.actions, ...released.more].map((a) => a.label)).not.toContain("Reopen");
    const closure = {
      kind: "exception" as const,
      reasonCode: "rolled_back" as const,
      reason: "",
      actorId: "ana",
      closedAt: DONE_AT,
      release: null,
    };
    const closed = currentStep(input({ status: "done", exceptionClosure: closure }, ANA, at(DONE_AT)));
    expect([...closed.actions, ...closed.more].map((a) => a.label)).not.toContain("Reopen");
  });
});

describe("Live journey (B1, C2-4)", () => {
  const read = (facts: Facts) => ({
    journey: journeyStatus({
      status: facts.status,
      releaseState: facts.releaseState ?? null,
      outcomeClosure: null,
      exceptionClosure: null,
    }),
    workStatus: facts.status,
    release: facts.releaseState?.release ?? null,
  });
  const live = (status: RequestStatus, closed: { withoutResult: boolean } | null = null) => ({ status, closed });

  it("B1: follows Pick up, Mark Done and Reopen before the reads do, and holds until they agree", () => {
    expect(liveJourney(read({ status: "open" }), live("in_progress"))).toEqual({
      journey: { status: "in_progress", label: "In progress", withoutResult: false },
      workStatus: "in_progress",
      held: true,
    });
    expect(liveJourney(read({ status: "in_progress" }), live("done"))).toMatchObject({
      journey: { status: "done" },
      workStatus: "done",
      held: true,
    });
    expect(liveJourney(read({ status: "done" }), live("in_progress"))).toMatchObject({
      journey: { status: "in_progress" },
      held: true,
    });
    expect(liveJourney(read({ status: "done", releaseState: releaseState(release) }), live("done"))).toMatchObject({
      journey: { status: "measuring" },
      held: false,
    });
  });

  it("C2-4: shows Closed straight after a close saves, until the reads bring the closure", () => {
    expect(
      liveJourney(read({ status: "done", releaseState: releaseState(release) }), live("done", { withoutResult: true })),
    ).toEqual({
      journey: { status: "closed", label: "Closed without a result", withoutResult: true },
      workStatus: "done",
      held: true,
    });
    expect(
      liveJourney(
        read({ status: "done", releaseState: releaseState(release) }),
        live("done", { withoutResult: false }),
      ),
    ).toMatchObject({ journey: { status: "closed", label: "Closed" }, held: true });
    const closedRead = {
      journey: { status: "closed" as const, label: "Closed" as const, withoutResult: false },
      workStatus: "done" as const,
      release,
    };
    expect(liveJourney(closedRead, live("done", { withoutResult: false }))).toEqual({
      journey: closedRead.journey,
      workStatus: "done",
      held: false,
    });
  });

  it("B1, C2-4: offers nothing on a held step, picked up or closed here", () => {
    const pickedUp = currentStep(
      input({ status: "open" }, ANA, liveJourney(read({ status: "open" }), live("in_progress"))),
    );
    expect(pickedUp).toMatchObject({ status: "in_progress", actions: [], more: [] });
    const closing = currentStep(
      input(
        { status: "done", releaseState: releaseState(release) },
        ANA,
        liveJourney(
          read({ status: "done", releaseState: releaseState(release) }),
          live("done", { withoutResult: true }),
        ),
      ),
    );
    expect(closing).toMatchObject({ status: "closed", label: "Closed without a result", actions: [], more: [] });
  });
});
