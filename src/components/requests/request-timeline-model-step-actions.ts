import { formatRequestCode } from "@/lib/request-code";
import { reopenEndsAt } from "@/lib/reopen-window";
import type { JourneyAction, JourneyStatus } from "@/lib/request-journey";
import type { StepAction, TimelineAction, TimelineInput, TimelineStep } from "./request-timeline-model";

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
 * Per step, the actions in the order shown. `quiet` ones only appear when available. A step fills at most its one
 * `primary` action (#241: one main button); Add correction never is, and Close without a result only on the Done step of
 * a Request with no measurable impact (#309), which has no release to record. `more` ones sit behind the step's "More"
 * button, Void incorrect release last and set apart (#235 item 16). Create follow-up Request is a quiet button on
 * Measuring, between Close Request and More, as on Closed (#563).
 */
type Slot = { action: StepAction; quiet?: true; primary?: true; more?: true; separated?: true };
const STEP_ACTIONS: Partial<Record<JourneyStatus, Slot[]>> = {
  in_progress: [{ action: "closeWithoutResult" }, { action: "handover", quiet: true }],
  done: [
    { action: "release", primary: true },
    { action: "reopen", quiet: true },
    { action: "closeWithoutResult" },
    { action: "handover", quiet: true },
  ],
  measuring: [
    { action: "close", primary: true },
    { action: "followUp", quiet: true },
    { action: "closeWithoutResult", more: true },
    { action: "correctRelease", more: true },
    { action: "handover", quiet: true, more: true },
    { action: "voidRelease", more: true, separated: true },
  ],
  closed: [{ action: "correctClosure" }, { action: "followUp", quiet: true }, { action: "handover", quiet: true }],
};
const NO_MEASURABLE_IMPACT_DONE: Slot[] = [
  { action: "closeWithoutResult", primary: true },
  { action: "release" },
  { action: "reopen", quiet: true },
  { action: "handover", quiet: true },
];
const slotsFor = (status: JourneyStatus, noMeasurableImpact: boolean) =>
  status === "done" && noMeasurableImpact ? NO_MEASURABLE_IMPACT_DONE : (STEP_ACTIONS[status] ?? []);

/**
 * Reopen, for whoever may record the release (an active Member or Admin: the server's undo-Mark-Done rule), until 15
 * minutes after the saved Done time. Recording the release moves the Request on to Measuring, which ends it. A Request
 * with no measurable impact refuses its release to everyone that rule lets in, and only to them (#309).
 */
function canReopen({
  actions: { release },
  doneAt,
  clock,
}: Pick<TimelineInput, "actions" | "doneAt" | "clock">): boolean {
  return (
    (release.allowed || release.code === "no_measurable_impact") &&
    doneAt !== null &&
    clock.getTime() < reopenEndsAt(doneAt)
  );
}

type StepActionsInput = Pick<
  TimelineInput,
  "isGuest" | "readOnly" | "actions" | "hasAgreedResult" | "noMeasurableImpact"
> &
  Partial<Pick<TimelineInput, "doneAt" | "clock">>;

function stepActions(input: StepActionsInput, status: JourneyStatus): Pick<TimelineStep, "actions" | "more"> {
  if (input.isGuest || input.readOnly) return { actions: [], more: [] };
  const shown: TimelineAction[] = [];
  const more: TimelineAction[] = [];
  for (const { action, quiet, primary, more: behindMore, separated } of slotsFor(status, input.noMeasurableImpact)) {
    // Reopen shows only while it can be used: it never says why not.
    if (action === "reopen") {
      if (input.clock && canReopen({ actions: input.actions, doneAt: input.doneAt ?? null, clock: input.clock }))
        shown.push({ action, label: REOPEN_LABEL, emphasis: "secondary", available: true });
      continue;
    }
    let availability = input.actions[action];
    if (action === "close" && availability.allowed && !input.hasAgreedResult)
      availability = { allowed: false, reason: "There is no agreed goal to measure against." };
    const placed = {
      action,
      label: ACTION_LABELS[action],
      emphasis: primary && availability.allowed ? ("primary" as const) : ("secondary" as const),
      ...(separated ? { separated } : {}),
    };
    if (availability.allowed) {
      (behindMore ? more : shown).push({ ...placed, available: true });
      continue;
    }
    // One reason is enough: the same refusal twice in a step says nothing new. A refusal is never hidden in a menu.
    if (quiet || shown.some((a) => !a.available && a.reason === availability.reason)) continue;
    shown.push({
      ...placed,
      available: false,
      reason: availability.reason,
      ...(availability.opensOn ? { opensOn: availability.opensOn } : {}),
    });
  }
  return { actions: shown, more };
}

export { stepActions };
