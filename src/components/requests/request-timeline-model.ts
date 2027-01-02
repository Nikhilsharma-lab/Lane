/**
 * The reader's own step on the Request's journey (#134), Open → In progress → Done → Measuring → Closed, as the Activity
 * section offers it after the stream (spec #715, #721): only the actions the reader can take now, each plain (the bar
 * holds the filled copy), the rarer ones behind More. Actions come from the journey module, so the page never offers
 * what the server refuses. Viewers get none. Pure and client-safe.
 */
import { plannedDay } from "@/lib/dates";
import {
  journeyOf,
  type Journey,
  type JourneyAction,
  type JourneyActions,
  type JourneyLabel,
  type JourneyStatus,
} from "@/lib/request-journey";
import type { RequestStatus } from "@/lib/request-lifecycle";
import type { OutcomeClosure } from "@/lib/request-outcome";
import type { ReleaseFact } from "@/lib/request-release";
import { stepActions } from "./request-timeline-model-step-actions";

/** A step's action: a journey action's form, or Reopen (the undo of Mark Done, not a journey action). */
export type StepAction = JourneyAction | "reopen";

/** An action the reader can take now; a `separated` item in a More menu sits apart, at its end. */
export type TimelineAction = { action: StepAction; label: string; separated?: true };

export type CurrentStep = {
  status: JourneyStatus;
  label: JourneyLabel;
  actions: TimelineAction[];
  /** The step's less common actions, behind one "More" button. */
  more: TimelineAction[];
};

export type StepInput = {
  journey: Journey;
  /** A Viewer (#210): no step offers an action. */
  readOnly?: boolean;
  actions: JourneyActions;
  /** A measured close needs the agreed Expected impact to measure against. */
  hasAgreedResult: boolean;
  /** #309: the Goal is No measurable impact, so there's no release to record and the Requester closes it without a result. */
  noMeasurableImpact: boolean;
  doneAt: string | null;
  /** The viewer's clock, to the moment: Reopen's 15 minutes run on it. */
  clock: Date;
  /** The reads are behind the live Request (`liveJourney`): the step offers nothing until they agree. */
  held?: boolean;
};

/** The reader's current step and what they can do on it. */
export function currentStep(input: StepInput): CurrentStep {
  const { status, label } = input.journey;
  return { status, label, ...(input.held ? { actions: [], more: [] } : stepActions(input, status)) };
}

// Lines the stream's rows word alike (request-activity-model.ts). Planned days (#261): the same day for everyone.
export const observedLine = (closure: Pick<OutcomeClosure, "observedFrom" | "observedTo">, now = new Date()) =>
  `Observed ${plannedDay(closure.observedFrom, { now })} to ${plannedDay(closure.observedTo, { now })}.`;
export const fixedWindowLine = (fact: ReleaseFact, now = new Date()) =>
  `Agreed fixed window: ${plannedDay(fact.startDate, { now })} to ${plannedDay(fact.dueDate, { now })}. Release timing does not move these dates.`;
export const DUE_DATE_LINE = "The due date does not close this Request automatically.";
/** The line under both close forms' buttons (#279): closing is permanent. */
export const CLOSED_NEXT = "Closed Requests can’t be reopened.";

/**
 * B1, C2-4: the step as the live Request has it. The bar and the properties move the Request in the same frame (the
 * pending-mutation overlay), and a saved close is known before the journey's reads bring it back. Until the reads
 * agree, the step is `held`: its actions wait for them. Pick up, Mark Done and Reopen only change the work status; a
 * release and a closure come from the reads.
 */
export function liveJourney(
  read: { journey: Journey; workStatus: RequestStatus; release: ReleaseFact | null },
  live: { status: RequestStatus; closed: { withoutResult: boolean } | null },
): { journey: Journey; workStatus: RequestStatus; held: boolean } {
  if (read.journey.status === "closed") return { journey: read.journey, workStatus: read.workStatus, held: false };
  if (live.closed)
    return { journey: journeyOf("closed", live.closed.withoutResult), workStatus: read.workStatus, held: true };
  if (live.status === read.workStatus) return { journey: read.journey, workStatus: read.workStatus, held: false };
  const status: JourneyStatus = live.status === "done" && read.release ? "measuring" : live.status;
  return { journey: journeyOf(status, false), workStatus: live.status, held: true };
}

/** The step's buttons as the server decides them from the saved Request, held at their size until the reads arrive (#295). */
export type StepOutline = Pick<CurrentStep, "actions" | "more">;
