import { describe, expect, it } from "vitest";
import type { JourneyViewer } from "@/lib/request-journey";
import { currentStep } from "./request-timeline-model";
import { journeyPopupDescription } from "./request-timeline-model-step-actions";
import {
  ADMIN,
  ANA,
  DEV,
  VIEWER,
  actionsOf,
  input,
  moreOf,
  release,
  releaseState,
  type Facts,
} from "./request-timeline-model-fixtures";

// Spec #715 (#721): the reader's step after the Activity stream offers only what they can take now, each plain (the
// bar holds the filled copy), in today's split between visible buttons and More (decision 8). No refusal is shown.
const measuring: Facts = { status: "done", releaseState: releaseState(release) };
const DUE = { now: new Date("2026-10-28T08:00:00Z") };

describe("the reader's step", () => {
  it("is the Request's current step, by its name", () => {
    expect(currentStep(input({ status: "in_progress" }, ANA))).toMatchObject({
      status: "in_progress",
      label: "In progress",
    });
    expect(currentStep(input(measuring, ANA))).toMatchObject({ status: "measuring", label: "Measuring" });
  });

  // B36 (#235 i16), C2-11: Measuring's rarer actions sit in a More menu with Void last and set apart.
  // #563: Create follow-up Request is a visible button after Close Request, as on Closed.
  it("offers the Requester Close Request once it opens, then Create follow-up Request, with the rest under More and Void last (B36, #563)", () => {
    expect(actionsOf(currentStep(input(measuring, ANA, DUE)))).toEqual(["Close Request", "Create follow-up Request"]);
    expect(moreOf(currentStep(input(measuring, ANA, DUE)))).toEqual([
      "Close without a result",
      "Correct release",
      "Void incorrect release (set apart)",
    ]);
    // Before the due date the bar says when Close opens: the step shows no greyed Close Request.
    expect(actionsOf(currentStep(input(measuring, ANA)))).toEqual(["Create follow-up Request"]);
  });

  it("shows a teammate only what they can do: no Close Request and no word of who can", () => {
    const step = currentStep(input(measuring, DEV, DUE));
    expect(actionsOf(step)).toEqual(["Create follow-up Request"]);
    expect(moreOf(step)).toEqual(["Correct release", "Void incorrect release (set apart)"]);
    expect(JSON.stringify(step)).not.toMatch(/Only the Requester|reason/);
  });

  it("puts an admin's handover under More, before Void", () => {
    expect(moreOf(currentStep(input(measuring, ADMIN, {}, false)))).toEqual([
      "Correct release",
      "Hand over to a new Requester",
      "Void incorrect release (set apart)",
    ]);
  });

  it("lets any member record the release at Done, and keeps Close without a result with the Requester", () => {
    expect(actionsOf(currentStep(input({ status: "done" }, ANA)))).toEqual([
      "Record release",
      "Close without a result",
    ]);
    expect(actionsOf(currentStep(input({ status: "done" }, DEV)))).toEqual(["Record release"]);
  });

  it("offers handover to an admin from pickup once the Requester has lost access, and hides it otherwise", () => {
    expect(actionsOf(currentStep(input({ status: "in_progress" }, ADMIN, {}, false)))).toContain(
      "Hand over to a new Requester",
    );
    expect(actionsOf(currentStep(input({ status: "in_progress" }, ADMIN))).join()).not.toContain("Hand over");
    expect(actionsOf(currentStep(input({ status: "in_progress" }, DEV, {}, false))).join()).not.toContain("Hand over");
  });

  // #210: a Viewer reads the whole Request, including ones they filed as a Member, with nothing to do.
  it("offers a Viewer nothing", () => {
    for (const facts of [{ status: "in_progress" }, { status: "done" }, measuring] satisfies Facts[]) {
      const step = currentStep(input(facts, VIEWER, DUE));
      expect([...step.actions, ...step.more]).toEqual([]);
    }
  });

  // #563: the follow-up opens once the work is released, and until then isn't shown, not even greyed.
  it("offers no follow-up before the release", () => {
    for (const facts of [{ status: "in_progress" }, { status: "done" }] satisfies Facts[]) {
      const step = currentStep(input(facts, ANA));
      expect([...step.actions, ...step.more].map((a) => a.label)).not.toContain("Create follow-up Request");
    }
  });

  it("offers a former member nothing, and says nothing about why", () => {
    const step = currentStep(input({ status: "done" }, { id: "dev", role: "member", active: false }));
    expect([...step.actions, ...step.more]).toEqual([]);
  });

  it("lets the Requester add a correction once Closed, and offers a teammate only the follow-up", () => {
    const closure = { kind: "measured" as const, actorId: "ana", closedAt: "2026-10-29T08:00:00Z", release };
    const closed: Facts = { ...measuring, outcomeClosure: closure };
    expect(actionsOf(currentStep(input(closed, ANA)))).toEqual(["Add correction", "Create follow-up Request"]);
    expect(actionsOf(currentStep(input(closed, DEV)))).toEqual(["Create follow-up Request"]);
  });

  it("can't offer a measured close without an agreed result", () => {
    const due = { status: "done", releaseState: releaseState({ ...release, dueDate: "2026-10-25" }) } satisfies Facts;
    expect(actionsOf(currentStep(input(due, ANA, { hasAgreedResult: false })))).not.toContain("Close Request");
  });

  // #309: a Goal of No measurable impact has no release to record; the Requester closes it without a result.
  it("puts Close without a result first on Done with no measurable impact, for the Requester only", () => {
    const facts: Facts = { status: "done", noMeasurableImpactReason: "A copy change" };
    expect(actionsOf(currentStep(input(facts, ANA)))).toEqual(["Close without a result"]);
    expect(actionsOf(currentStep(input(facts, DEV)))).toEqual([]);
  });

  it("offers nothing on a held step, while the reads catch up with a move (B1)", () => {
    const step = currentStep(input({ status: "done" }, ANA, { held: true }));
    expect([...step.actions, ...step.more]).toEqual([]);
  });

  it("never draws a refusal, whoever reads and wherever the Request is", () => {
    const people: JourneyViewer[] = [ANA, DEV, ADMIN, VIEWER, { id: "dev", role: "member", active: false }];
    const stages: Facts[] = [{ status: "in_progress" }, { status: "done" }, measuring];
    for (const viewer of people)
      for (const facts of stages)
        for (const step of [currentStep(input(facts, viewer)), currentStep(input(facts, viewer, DUE))])
          for (const action of [...step.actions, ...step.more])
            expect(Object.keys(action).sort()).not.toContain("reason");
  });
});

// #563: the follow-up popup says, under its heading, which Request "This Request" is.
describe("Journey popup description", () => {
  const original = { requestNumber: 12, title: "Checkout drops saved cards" };
  it("names the original by its saved code and title on the follow-up popup", () => {
    expect(journeyPopupDescription("followUp", original)).toBe("Follow-up of LAN-12 · Checkout drops saved cards");
  });
  it("adds nothing under the other popups' headings", () => {
    for (const action of [
      "close",
      "closeWithoutResult",
      "correctRelease",
      "handover",
      "release",
      "voidRelease",
    ] as const)
      expect(journeyPopupDescription(action, original)).toBeUndefined();
  });
});
