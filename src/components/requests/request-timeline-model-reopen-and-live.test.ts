import { describe, expect, it } from "vitest";
import { journeyStatus, type JourneyViewer } from "@/lib/request-journey";
import type { RequestStatus } from "@/lib/request-lifecycle";
import { reopenEndsAt } from "@/lib/reopen-window";
import { liveJourney, timelineSteps, type TimelineInput } from "./request-timeline-model";
import {
  ANA,
  DEV,
  GUEST,
  actionsOf,
  input,
  release,
  releaseState,
  said,
  step,
  type Facts,
} from "./request-timeline-model-fixtures";

// Reopen (#241 d2): the Done step's way back to In progress, for 15 minutes from the saved Done time, offered to whoever
// may record the release (the server's undo rule: an active Member or Admin), and never once a release is recorded.
describe("Reopen", () => {
  const DONE_AT = "2026-10-25T11:50:00Z";
  const at = (iso: string) => ({ doneAt: DONE_AT, clock: new Date(iso) });
  const done = (viewer: JourneyViewer, more: Partial<TimelineInput>) =>
    step(timelineSteps(input({ status: "done" }, viewer, more)), "done");

  it("offers Reopen on the Done step for 15 minutes after Mark Done, beside Record release and never filled", () => {
    expect(done(DEV, at("2026-10-25T12:04:59Z")).actions.map((a) => [a.label, a.emphasis])).toEqual([
      ["Record release", "primary"],
      ["Reopen", "secondary"],
      ["Close without a result", "secondary"],
    ]);
    expect(actionsOf(done(DEV, at("2026-10-25T12:05:00Z")))).toEqual([
      "Record release",
      "Close without a result: Only the Requester, Ana, can close this.",
    ]);
    expect(reopenEndsAt(DONE_AT)).toBe(Date.parse("2026-10-25T12:05:00Z"));
  });

  it("counts from the Done time only: a Done Request with no saved Done time offers none", () => {
    expect(actionsOf(done(ANA, { doneAt: null, clock: new Date(DONE_AT) }))).not.toContain("Reopen");
  });

  it("isn't offered to a Guest, a Viewer or a former member, nor once the release is recorded or the Request closed", () => {
    expect(done(GUEST, at(DONE_AT)).actions).toEqual([]);
    expect(done({ id: "ana", role: "viewer", active: false }, { ...at(DONE_AT), readOnly: true }).actions).toEqual([]);
    expect(actionsOf(done({ id: "dev", role: "member", active: false }, at(DONE_AT)))).not.toContain("Reopen");
    const released = timelineSteps(input({ status: "done", releaseState: releaseState(release) }, DEV, at(DONE_AT)));
    expect(released.flatMap((s) => [...s.actions, ...s.more]).map((a) => a.label)).not.toContain("Reopen");
    const closure = {
      kind: "exception" as const,
      reasonCode: "rolled_back" as const,
      reason: "",
      actorId: "ana",
      closedAt: DONE_AT,
      release: null,
    };
    const closed = timelineSteps(input({ status: "done", exceptionClosure: closure }, ANA, at(DONE_AT)));
    expect(closed.flatMap((s) => [...s.actions, ...s.more]).map((a) => a.label)).not.toContain("Reopen");
  });
});

// B16: the audience in the plan's own words. Lane's own labels read lower-case mid-sentence; a name someone typed stays as typed.
describe("Journey audience", () => {
  it("names Lane's audience labels in lower case mid-sentence, and a typed name as typed", () => {
    const doneNext = (audience: string) =>
      step(timelineSteps(input({ status: "done" }, DEV, { audience })), "done").next;
    expect(doneNext("All users")).toBe(
      "Record the release once the work reaches all users. Anyone working on this Request can record it.",
    );
    expect(doneNext("Returning users")).toBe(
      "Record the release once the work reaches returning users. Anyone working on this Request can record it.",
    );
    expect(doneNext("EU beta testers")).toBe(
      "Record the release once the work reaches EU beta testers. Anyone working on this Request can record it.",
    );
  });

  it("words an older release's saved audience the same way, without changing it", () => {
    const released = (audience: string) =>
      said(
        step(
          timelineSteps(input({ status: "done", releaseState: releaseState({ ...release, audience }) }, ANA)),
          "measuring",
        ),
      );
    expect(released("Everyone this Request is for")).toEqual([
      "Released to everyone this Request is for on 21 Oct, recorded by Dev.",
    ]);
    expect(released("All users")).toEqual(["Released to all users on 21 Oct, recorded by Dev."]);
  });
});

// B1, C2-4: the Journey shows the live Request's step (the strip's) while its reads catch up, holding what only they can say.
describe("Live journey", () => {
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

  it("follows Pick up, Mark Done and Reopen before the reads do, and holds until they agree", () => {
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

  it("shows Closed straight after a close saves, until the reads bring the closure", () => {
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

  it("offers nothing on a held step, and a held close still says where it stopped and that it can't be reopened", () => {
    const pickedUp = timelineSteps(
      input({ status: "open" }, ANA, {
        ...liveJourney(read({ status: "open" }), live("in_progress")),
        assigneeName: "Dev",
      }),
    );
    expect(step(pickedUp, "in_progress")).toMatchObject({
      state: "current",
      actions: [],
      more: [],
      next: "Dev is working on this. Mark Done when the work is finished.",
    });
    expect(said(step(pickedUp, "in_progress"))).toEqual(["Picked up by Dev."]);
    const closing = timelineSteps(
      input(
        { status: "done", releaseState: releaseState(release) },
        ANA,
        liveJourney(
          read({ status: "done", releaseState: releaseState(release) }),
          live("done", { withoutResult: true }),
        ),
      ),
    );
    expect(closing.map((s) => [s.label, s.state])).toEqual([
      ["Open", "finished"],
      ["In progress", "finished"],
      ["Done", "finished"],
      ["Measuring", "finished"],
      ["Closed without a result", "current"],
    ]);
    expect(step(closing, "closed")).toMatchObject({
      happened: [],
      next: "Closed Requests can’t be reopened.",
      actions: [],
      more: [],
    });
  });
});
