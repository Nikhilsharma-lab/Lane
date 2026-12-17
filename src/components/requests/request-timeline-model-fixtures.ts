import { journeyActions, journeyStatus, type JourneyViewer } from "@/lib/request-journey";
import type { RequestStatus } from "@/lib/request-lifecycle";
import type { ReleaseFact, ReleaseState } from "@/lib/request-release";
import { momentDay } from "@/lib/dates";
import type { TimelineInput, TimelineStep } from "./request-timeline-model";

// The Request page's timeline: what each step says to whoever is looking (#134).
const NOW = new Date("2026-10-25T12:00:00Z");
const release: ReleaseFact = {
  exposureDate: "2026-10-21",
  audience: "All shoppers",
  evidence: "Feature flag at 100%",
  dueDate: "2026-10-28",
  startDate: "2026-10-21",
  windowKind: "relative",
};
const releaseState = (fact: ReleaseFact | null): ReleaseState => ({
  version: 1,
  ownerId: "ana",
  release: fact,
  history: fact
    ? [
        {
          operationId: "op",
          fingerprint: "f",
          actorId: "dev",
          at: "2026-10-21T09:00:00Z",
          input: { kind: "release", exposureDate: fact.exposureDate, evidence: fact.evidence, audienceConfirmed: true },
          previousRelease: null,
          release: fact,
          previousOwnerId: "ana",
          ownerId: "ana",
          revision: 4,
        },
      ]
    : [],
});
const NAMES: Record<string, string> = { ana: "Ana", dev: "Dev", sam: "Sam" };
const ANA: JourneyViewer = { id: "ana", role: "member", active: true };
const DEV: JourneyViewer = { id: "dev", role: "member", active: true };
const ADMIN: JourneyViewer = { id: "sam", role: "admin", active: true };
const VIEWER: JourneyViewer = { id: "ana", role: "viewer", active: false };

type Facts = {
  status: RequestStatus;
  releaseState?: ReleaseState | null;
  outcomeClosure?: TimelineInput["closure"];
  exceptionClosure?: TimelineInput["closure"];
  noMeasurableImpactReason?: string;
};
function input(
  facts: Facts,
  viewer: JourneyViewer,
  more: Partial<TimelineInput> = {},
  requesterActive = true,
): TimelineInput {
  const saved = {
    status: facts.status,
    releaseState: facts.releaseState ?? null,
    outcomeClosure: facts.outcomeClosure ?? null,
    exceptionClosure: facts.exceptionClosure ?? null,
    createdBy: "ana",
    takenOnBy: null,
    noMeasurableImpactReason: facts.noMeasurableImpactReason ?? null,
  };
  const closure = facts.outcomeClosure ?? facts.exceptionClosure ?? null;
  return {
    journey: journeyStatus(saved),
    workStatus: facts.status,
    readOnly: viewer.role === "viewer",
    audience: "All shoppers",
    requesterName: "Ana",
    requestedBy: "Ana",
    requestedAt: "2026-10-01T10:00:00Z",
    assigneeName: facts.status === "open" ? null : "Dev",
    pickedUpAt: null,
    doneAt: facts.status === "done" ? "2026-10-20T15:00:00Z" : null,
    release: facts.releaseState?.release ?? null,
    releaseHistory: facts.releaseState?.history ?? [],
    closure,
    names: NAMES,
    hasAgreedResult: !facts.noMeasurableImpactReason,
    noMeasurableImpact: Boolean(facts.noMeasurableImpactReason),
    now: NOW,
    clock: NOW,
    // The server decides the actions on its own clock: the fixture's day, unless a test moves it.
    actions: journeyActions(saved, viewer, { requesterName: "Ana", requesterActive }, more.now ?? NOW),
    ...more,
  };
}
const step = (steps: TimelineStep[], status: TimelineStep["status"]) => steps.find((s) => s.status === status)!;
/** A step's lines as a viewer in `timeZone` reads them: each moment as its day there. */
const said = (s: TimelineStep, timeZone = "UTC") =>
  s.happened.map((line) =>
    line.map((part) => (typeof part === "string" ? part : momentDay(part.at, { now: NOW, timeZone }))).join(""),
  );
const actionsOf = (s: Pick<TimelineStep, "actions">) =>
  s.actions.map((a) => (a.available ? a.label : `${a.label}: ${a.reason}`));
/** The More menu's items, in order; the one set apart from the rest says so. */
const moreOf = (s: Pick<TimelineStep, "more">) => s.more.map((a) => (a.separated ? `${a.label} (set apart)` : a.label));

export { ADMIN, ANA, DEV, NOW, VIEWER, actionsOf, input, moreOf, release, releaseState, said, step, type Facts };
