import { formatRequestCode } from "@/lib/request-code";
import { reopenEndsAt } from "@/lib/reopen-window";
import type { JourneyAction, JourneyStatus } from "@/lib/request-journey";
import type { CurrentStep, StepAction, StepInput, TimelineAction } from "./request-timeline-model";

export const ACTION_LABELS: Record<JourneyAction, string> = {
  release: "Record release",
  correctRelease: "Correct release",
  voidRelease: "Void incorrect release",
  close: "Close Request",
  closeWithoutResult: "Close without a result",
  correctClosure: "Add correction",
  handover: "Hand over to a new Requester",
  followUp: "Create follow-up Request",
};

export const REOPEN_LABEL = "Reopen";

/**
 * The line under a Journey popup's heading, or none. The follow-up popup names the Request it follows up, by its saved
 * code and title, so "This Request" in its form is never in doubt (#563).
 */
export function journeyPopupDescription(
  action: JourneyAction,
  request: { requestNumber: number; title: string },
): string | undefined {
  return action === "followUp"
    ? `Follow-up of ${formatRequestCode(request.requestNumber)} · ${request.title}`
    : undefined;
}

/**
 * Per step, the actions in the order shown (spec #715, #721: today's split, decision 8). Only what the reader can take
 * now is drawn, each plain: the bar's slot holds the one filled copy, and a refusal is never shown. `more` ones sit
 * behind the step's "More" button, Void incorrect release last and set apart (#235 item 16, B36). Create follow-up
 * Request is a visible button on Measuring, after Close Request, as on Closed (#563). Reopen is a visible button on Done
 * while it can be used (B32).
 */
type Slot = { action: StepAction; more?: true; separated?: true };
const STEP_ACTIONS: Partial<Record<JourneyStatus, Slot[]>> = {
  in_progress: [{ action: "closeWithoutResult" }, { action: "handover" }],
  done: [{ action: "release" }, { action: "reopen" }, { action: "closeWithoutResult" }, { action: "handover" }],
  measuring: [
    { action: "close" },
    { action: "followUp" },
    { action: "closeWithoutResult", more: true },
    { action: "correctRelease", more: true },
    { action: "handover", more: true },
    { action: "voidRelease", more: true, separated: true },
  ],
  closed: [{ action: "correctClosure" }, { action: "followUp" }, { action: "handover" }],
};
/** #309: with no measurable impact, closing without a result comes first on Done; there's no release to record. */
const NO_MEASURABLE_IMPACT_DONE: Slot[] = [
  { action: "closeWithoutResult" },
  { action: "release" },
  { action: "reopen" },
  { action: "handover" },
];
const slotsFor = (status: JourneyStatus, noMeasurableImpact: boolean) =>
  status === "done" && noMeasurableImpact ? NO_MEASURABLE_IMPACT_DONE : (STEP_ACTIONS[status] ?? []);

/**
 * Reopen, for whoever may record the release (an active Member or Admin: the server's undo-Mark-Done rule), until 15
 * minutes after the saved Done time. Recording the release moves the Request on to Measuring, which ends it. A Request
 * with no measurable impact refuses its release to everyone that rule lets in, and only to them (#309).
 */
function canReopen({ actions: { release }, doneAt, clock }: Pick<StepInput, "actions" | "doneAt" | "clock">): boolean {
  return (
    (release.allowed || release.code === "no_measurable_impact") &&
    doneAt !== null &&
    clock.getTime() < reopenEndsAt(doneAt)
  );
}

type StepActionsInput = Pick<StepInput, "readOnly" | "actions" | "hasAgreedResult" | "noMeasurableImpact"> &
  Partial<Pick<StepInput, "doneAt" | "clock">>;

function stepActions(input: StepActionsInput, status: JourneyStatus): Pick<CurrentStep, "actions" | "more"> {
  if (input.readOnly) return { actions: [], more: [] };
  const shown: TimelineAction[] = [];
  const more: TimelineAction[] = [];
  for (const { action, more: behindMore, separated } of slotsFor(status, input.noMeasurableImpact)) {
    if (action === "reopen") {
      if (input.clock && canReopen({ actions: input.actions, doneAt: input.doneAt ?? null, clock: input.clock }))
        shown.push({ action, label: REOPEN_LABEL });
      continue;
    }
    // A measured close needs the agreed goal to measure against.
    if (!input.actions[action].allowed || (action === "close" && !input.hasAgreedResult)) continue;
    (behindMore ? more : shown).push({ action, label: ACTION_LABELS[action], ...(separated ? { separated } : {}) });
  }
  return { actions: shown, more };
}

export { stepActions };
