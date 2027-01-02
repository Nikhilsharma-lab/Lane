import { journeyActions, journeyStatus, type JourneyViewer } from "@/lib/request-journey";
import type { RequestStatus } from "@/lib/request-lifecycle";
import type { OutcomeClosure, OutcomeException } from "@/lib/request-outcome";
import type { ReleaseFact, ReleaseState } from "@/lib/request-release";
import type { CurrentStep, StepInput } from "./request-timeline-model";

// The reader's step after the Activity stream: what it offers whoever is looking (#134, #721).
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
const ANA: JourneyViewer = { id: "ana", role: "member", active: true };
const DEV: JourneyViewer = { id: "dev", role: "member", active: true };
const ADMIN: JourneyViewer = { id: "sam", role: "admin", active: true };
const VIEWER: JourneyViewer = { id: "ana", role: "viewer", active: false };

type Closure = Pick<OutcomeClosure, "kind" | "actorId" | "closedAt" | "release"> | Partial<OutcomeException>;
type Facts = {
  status: RequestStatus;
  releaseState?: ReleaseState | null;
  outcomeClosure?: Closure;
  exceptionClosure?: Closure;
  noMeasurableImpactReason?: string;
};
/** What the step reads for `viewer` on a Request filed by Ana, at the fixture's moment unless a test moves it. */
function input(
  facts: Facts,
  viewer: JourneyViewer,
  more: Partial<StepInput> & { now?: Date } = {},
  requesterActive = true,
): StepInput {
  const saved = {
    status: facts.status,
    releaseState: facts.releaseState ?? null,
    outcomeClosure: (facts.outcomeClosure ?? null) as OutcomeClosure | null,
    exceptionClosure: (facts.exceptionClosure ?? null) as OutcomeException | null,
    createdBy: "ana",
    noMeasurableImpactReason: facts.noMeasurableImpactReason ?? null,
  };
  const { now = NOW, ...rest } = more;
  return {
    journey: journeyStatus(saved),
    readOnly: viewer.role === "viewer",
    hasAgreedResult: !facts.noMeasurableImpactReason,
    noMeasurableImpact: Boolean(facts.noMeasurableImpactReason),
    doneAt: facts.status === "done" ? "2026-10-20T15:00:00Z" : null,
    clock: now,
    // The server decides the actions on its own clock.
    actions: journeyActions(saved, viewer, { requesterName: "Ana", requesterActive }, now),
    ...rest,
  };
}
const actionsOf = (s: Pick<CurrentStep, "actions">) => s.actions.map((a) => a.label);
/** The More menu's items, in order; the one set apart from the rest says so. */
const moreOf = (s: Pick<CurrentStep, "more">) => s.more.map((a) => (a.separated ? `${a.label} (set apart)` : a.label));

export { ADMIN, ANA, DEV, NOW, VIEWER, actionsOf, input, moreOf, release, releaseState, type Facts };
