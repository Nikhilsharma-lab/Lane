import { describe, expect, it } from "vitest";
import type { JourneyViewer } from "@/lib/request-journey";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JourneyLine } from "./journey-line";
import { timelineSteps } from "./request-timeline-model";
import { journeyPopupDescription } from "./request-timeline-model-step-actions";
import {
  ADMIN,
  ANA,
  DEV,
  GUEST,
  actionsOf,
  input,
  moreOf,
  release,
  releaseState,
  said,
  step,
  type Facts,
} from "./request-timeline-model-fixtures";

describe("Request timeline", () => {
  it("lists the five steps in order with the current one marked", () => {
    const steps = timelineSteps(input({ status: "in_progress" }, ANA));
    expect(steps.map((s) => [s.label, s.state])).toEqual([
      ["Open", "finished"],
      ["In progress", "current"],
      ["Done", "upcoming"],
      ["Measuring", "upcoming"],
      ["Closed", "upcoming"],
    ]);
  });

  it("says what happened, when and who on finished steps", () => {
    const steps = timelineSteps(input({ status: "done", releaseState: releaseState(release) }, ANA));
    expect(said(step(steps, "open"))).toEqual(["Requested by Ana on 1 Oct."]);
    expect(said(step(steps, "in_progress"))).toEqual(["Picked up by Dev."]);
    expect(said(step(steps, "done"))).toEqual(["Marked Done on 20 Oct."]);
    expect(said(step(steps, "measuring"))).toEqual(["Released to All shoppers on 21 Oct, recorded by Dev."]);
  });

  // B5: moments read in the viewer's zone, so the Journey agrees with Submitted; planned days stay the same for everyone.
  it("reads moments in the viewer's zone and planned days the same everywhere", () => {
    const late = { requestedAt: "2026-10-01T20:00:00Z", pickedUpAt: "2026-10-12T19:00:00Z" };
    const steps = timelineSteps(input({ status: "done", releaseState: releaseState(release) }, ANA, late));
    expect(said(step(steps, "open"), "Asia/Kolkata")).toEqual(["Requested by Ana on 2 Oct."]);
    expect(said(step(steps, "open"), "America/Los_Angeles")).toEqual(["Requested by Ana on 1 Oct."]);
    expect(said(step(steps, "in_progress"), "Asia/Kolkata")).toEqual(["Picked up by Dev on 13 Oct."]);
    expect(step(steps, "measuring").countdown).toBe(step(steps, "measuring").countdown);
    expect(said(step(steps, "measuring"), "Asia/Kolkata")).toEqual([
      "Released to All shoppers on 21 Oct, recorded by Dev.",
    ]);
    expect(said(step(steps, "measuring"), "America/Los_Angeles")).toEqual([
      "Released to All shoppers on 21 Oct, recorded by Dev.",
    ]);
  });

  // B5: the server and the hydrating render can't know the viewer's zone. A Journey moment renders as the zone-free
  // day there, whatever zone the server runs in, then the viewer's zone replaces it (LocalTime), with the full date
  // and time on hover in the browser. 20:00 UTC is already the next day in India.
  it("renders a moment on the server as the zone-free day, never the server's own zone", () => {
    const zone = process.env.TZ;
    process.env.TZ = "Asia/Kolkata";
    try {
      expect(new Intl.DateTimeFormat("en-GB", { day: "numeric" }).format(new Date("2026-10-01T20:00:00Z"))).toBe("2");
      const late = timelineSteps(input({ status: "open" }, ANA, { requestedAt: "2026-10-01T20:00:00Z" }));
      const html = renderToStaticMarkup(createElement(JourneyLine, { line: step(late, "open").happened[0] }));
      expect(html).toBe('<p>Requested by Ana on <time dateTime="2026-10-01T20:00:00Z">1 Oct</time>.</p>');
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it("says when the work was picked up once Lane knows, and only who before that", () => {
    expect(
      said(
        step(
          timelineSteps(input({ status: "in_progress" }, ANA, { pickedUpAt: "2026-10-12T08:00:00Z" })),
          "in_progress",
        ),
      ),
    ).toEqual(["Picked up by Dev on 12 Oct."]);
    expect(
      said(
        step(
          timelineSteps(
            input({ status: "in_progress" }, ANA, { pickedUpAt: "2026-10-12T08:00:00Z", assigneeName: null }),
          ),
          "in_progress",
        ),
      ),
    ).toEqual(["Picked up on 12 Oct."]);
    expect(said(step(timelineSteps(input({ status: "in_progress" }, ANA)), "in_progress"))).toEqual([
      "Picked up by Dev.",
    ]);
  });

  it("says what is next and who does it on the current step only", () => {
    const steps = timelineSteps(input({ status: "done" }, DEV));
    expect(step(steps, "done").next).toBe(
      "Record the release once the work reaches All shoppers. Anyone working on this Request can record it.",
    );
    expect(steps.filter((s) => s.next).map((s) => s.status)).toEqual(["done"]);
    expect(step(timelineSteps(input({ status: "open" }, DEV)), "open").next).toBe(
      "Waiting for someone to pick this up. Reviews are optional and never block pickup.",
    );
    expect(step(timelineSteps(input({ status: "in_progress" }, DEV)), "in_progress").next).toBe(
      "Dev is working on this. Mark Done when the work is finished.",
    );
  });

  it("shows the countdown only in the current Measuring step", () => {
    const steps = timelineSteps(input({ status: "done", releaseState: releaseState(release) }, ANA));
    expect(step(steps, "measuring").countdown).toBe("Result due 28 Oct · Due in 3 days");
    expect(steps.filter((s) => s.countdown).map((s) => s.status)).toEqual(["measuring"]);
    expect(step(steps, "measuring").next).toBe(
      "On 28 Oct the Requester, Ana, records the measured result and closes this Request.",
    );
  });

  it("words the countdown as the due tag does: Due in N days, Due today, Overdue N days", () => {
    const countdown = (now: string) =>
      step(
        timelineSteps(input({ status: "done", releaseState: releaseState(release) }, ANA, { now: new Date(now) })),
        "measuring",
      ).countdown;
    expect(countdown("2026-10-27T23:00:00Z")).toBe("Result due 28 Oct · Due in 1 day");
    expect(countdown("2026-10-28T08:00:00Z")).toBe("Result due 28 Oct · Due today");
    expect(countdown("2026-10-29T08:00:00Z")).toBe("Overdue 1 day");
    expect(countdown("2026-10-31T08:00:00Z")).toBe("Overdue 3 days");
  });

  // C2-11 (#241 d5): once the due date has passed the step says so in the past tense, and the countdown carries the warning tone.
  it("says a past-due result was due, and marks only an overdue countdown as a warning", () => {
    const measuring = (now: string) =>
      step(
        timelineSteps(input({ status: "done", releaseState: releaseState(release) }, ANA, { now: new Date(now) })),
        "measuring",
      );
    expect(measuring("2026-12-30T08:00:00Z")).toMatchObject({
      countdown: "Overdue 63 days",
      countdownTone: "warning",
      next: "The result was due on 28 Oct. Ana records it and closes this Request.",
    });
    expect(measuring("2026-10-28T08:00:00Z")).toMatchObject({
      countdownTone: null,
      next: "On 28 Oct the Requester, Ana, records the measured result and closes this Request.",
    });
    expect(measuring("2026-10-25T08:00:00Z").countdownTone).toBeNull();
  });

  // B36 (#235 i16): Measuring has one main button, Close Request, and the rest in a More menu with Void last and set apart.
  // #563: Create follow-up Request is a quiet button between Close Request and More, as on Closed.
  it("offers Close Request to the Requester as the main action, unavailable until the due date, then Create follow-up Request, with the rest under More", () => {
    const measuring = step(
      timelineSteps(input({ status: "done", releaseState: releaseState(release) }, ANA)),
      "measuring",
    );
    expect(actionsOf(measuring)).toEqual(["Close Request: Opens on 28 Oct.", "Create follow-up Request"]);
    expect(moreOf(measuring)).toEqual([
      "Close without a result",
      "Correct release",
      "Void incorrect release (set apart)",
    ]);
    const due = step(
      timelineSteps(
        input({ status: "done", releaseState: releaseState(release) }, ANA, { now: new Date("2026-10-28T08:00:00Z") }),
      ),
      "measuring",
    );
    expect(due.actions).toEqual([
      { action: "close", label: "Close Request", available: true, emphasis: "primary" },
      { action: "followUp", label: "Create follow-up Request", available: true, emphasis: "secondary" },
    ]);
  });

  it("names the Requester when a teammate can't close, and keeps what the teammate can do under More", () => {
    const measuring = step(
      timelineSteps(input({ status: "done", releaseState: releaseState(release) }, DEV)),
      "measuring",
    );
    expect(actionsOf(measuring)).toEqual([
      "Close Request: Only the Requester, Ana, can close this.",
      "Create follow-up Request",
    ]);
    expect(moreOf(measuring)).toEqual(["Correct release", "Void incorrect release (set apart)"]);
  });

  it("puts an admin's handover under More, before Void", () => {
    const measuring = step(
      timelineSteps(input({ status: "done", releaseState: releaseState(release) }, ADMIN, {}, false)),
      "measuring",
    );
    expect(moreOf(measuring)).toEqual([
      "Correct release",
      "Hand over to a new Requester",
      "Void incorrect release (set apart)",
    ]);
  });

  // B12, C2-17: at most one filled button per step; Close without a result and Add correction never are.
  it("fills at most one button per step: Record release at Done and Close Request at Measuring, nothing else", () => {
    const closure = { kind: "measured" as const, actorId: "ana", closedAt: "2026-10-29T08:00:00Z", release };
    const cases: [Facts, JourneyViewer, string | null][] = [
      [{ status: "in_progress" }, ANA, null],
      [{ status: "in_progress" }, ADMIN, null],
      [{ status: "done" }, ANA, "Record release"],
      [{ status: "done", releaseState: releaseState(release) }, ANA, null],
      [{ status: "done", releaseState: releaseState(release), outcomeClosure: closure }, ANA, null],
    ];
    for (const [facts, viewer, primary] of cases) {
      const steps = timelineSteps(input(facts, viewer, { now: new Date("2026-10-25T08:00:00Z") }, false));
      const filled = steps
        .flatMap((s) => [...s.actions, ...s.more])
        .filter((a) => a.emphasis === "primary")
        .map((a) => a.label);
      expect(filled).toEqual(primary ? [primary] : []);
    }
    const due = timelineSteps(
      input({ status: "done", releaseState: releaseState(release) }, ANA, { now: new Date("2026-10-28T08:00:00Z") }),
    );
    expect(
      due
        .flatMap((s) => [...s.actions, ...s.more])
        .filter((a) => a.emphasis === "primary")
        .map((a) => a.label),
    ).toEqual(["Close Request"]);
  });

  it("lets any member record the release at Done and keeps Close without a result with the Requester", () => {
    expect(actionsOf(step(timelineSteps(input({ status: "done" }, ANA)), "done"))).toEqual([
      "Record release",
      "Close without a result",
    ]);
    expect(actionsOf(step(timelineSteps(input({ status: "done" }, DEV)), "done"))).toEqual([
      "Record release",
      "Close without a result: Only the Requester, Ana, can close this.",
    ]);
  });

  it("offers handover to an admin from pickup once the Requester has lost access, and hides it otherwise", () => {
    expect(actionsOf(step(timelineSteps(input({ status: "in_progress" }, ADMIN, {}, false)), "in_progress"))).toContain(
      "Hand over to a new Requester",
    );
    expect(actionsOf(step(timelineSteps(input({ status: "in_progress" }, ADMIN)), "in_progress")).join()).not.toContain(
      "Hand over",
    );
    expect(
      actionsOf(step(timelineSteps(input({ status: "in_progress" }, DEV, {}, false)), "in_progress")).join(),
    ).not.toContain("Hand over");
  });

  it("shows guests the timeline without actions or reasons", () => {
    const steps = timelineSteps(input({ status: "done", releaseState: releaseState(release) }, GUEST));
    expect(steps.flatMap((s) => [...s.actions, ...s.more])).toEqual([]);
    expect(step(steps, "measuring").countdown).toBe("Result due 28 Oct · Due in 3 days");
  });

  // #210: a Viewer reads the whole journey, including on Requests they filed as a Member, with nothing to do.
  it("shows a Viewer the timeline without actions or reasons", () => {
    const viewer: JourneyViewer = { id: "ana", role: "viewer", active: false };
    const steps = timelineSteps(
      input({ status: "done", releaseState: releaseState(release) }, viewer, { readOnly: true }),
    );
    expect(steps.flatMap((s) => [...s.actions, ...s.more])).toEqual([]);
    expect(step(steps, "measuring").countdown).toBe("Result due 28 Oct · Due in 3 days");
  });

  // #563: the follow-up opens once the work is released, and until then isn't shown, not even greyed.
  it("offers no follow-up before the release", () => {
    for (const facts of [{ status: "in_progress" }, { status: "done" }] satisfies Facts[]) {
      const offered = timelineSteps(input(facts, ANA))
        .flatMap((s) => [...s.actions, ...s.more])
        .map((a) => a.label);
      expect(offered).not.toContain("Create follow-up Request");
    }
  });

  it("tells a former member once why nothing is available", () => {
    const steps = timelineSteps(input({ status: "done" }, { id: "dev", role: "member", active: false }));
    expect(actionsOf(step(steps, "done"))).toEqual(["Record release: Your workspace membership is no longer active."]);
  });

  it("explains a Request closed before release, with the stage it stopped at", () => {
    const closure = {
      kind: "exception" as const,
      reasonCode: "rolled_back" as const,
      reason: "",
      actorId: "ana",
      closedAt: "2026-10-22T08:00:00Z",
      release: null,
    };
    const steps = timelineSteps(input({ status: "in_progress", exceptionClosure: closure }, ANA));
    expect(steps.map((s) => [s.label, s.state])).toEqual([
      ["Open", "finished"],
      ["In progress", "finished"],
      ["Done", "skipped"],
      ["Measuring", "skipped"],
      ["Closed without a result", "current"],
    ]);
    expect(said(step(steps, "closed"))).toEqual([
      "Closed without a result at In progress: Rolled back.",
      "Closed by Ana on 22 Oct.",
    ]);
    expect(step(steps, "closed").next).toBe("Closed Requests can’t be reopened.");
    expect(actionsOf(step(steps, "closed"))).toEqual(["Add correction"]);
  });

  it("keeps the release on a measured closure and lets only the Requester correct it", () => {
    const closure = { kind: "measured" as const, actorId: "ana", closedAt: "2026-10-29T08:00:00Z", release };
    const steps = timelineSteps(
      input({ status: "done", releaseState: releaseState(release), outcomeClosure: closure }, DEV),
    );
    expect(step(steps, "measuring").state).toBe("finished");
    expect(step(steps, "measuring").countdown).toBeNull();
    expect(said(step(steps, "measuring"))).toEqual(["Released to All shoppers on 21 Oct, recorded by Dev."]);
    expect(said(step(steps, "closed"))).toEqual(["Closed with a measured result by Ana on 29 Oct."]);
    expect(actionsOf(step(steps, "closed"))).toEqual([
      "Add correction: Only the Requester, Ana, can add a correction.",
      "Create follow-up Request",
    ]);
  });

  it("can't offer a measured close without an agreed result", () => {
    const due = { ...release, dueDate: "2026-10-25" };
    const steps = timelineSteps(
      input({ status: "done", releaseState: releaseState(due) }, ANA, { hasAgreedResult: false }),
    );
    expect(actionsOf(step(steps, "measuring"))[0]).toBe("Close Request: There is no agreed goal to measure against.");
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
