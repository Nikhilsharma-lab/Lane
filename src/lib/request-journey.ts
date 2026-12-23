/**
 * The Request journey: the one place that turns a Request's saved facts into what people see and may do.
 *
 *   Open → In progress → Done → Measuring → Closed   ("Closed without a result" is a form of Closed)
 *
 * The journey status is derived, never stored. The saved work status (open / in_progress / done), the
 * release record and the closure records stay as they are; everything else (list, board, peek, Request page,
 * filters, the Inbox) reads this module and never re-derives status itself. Vocabulary: GLOSSARY.md.
 *
 * This file is pure and client-safe. Its database twin, the list filter conditions, lives in
 * `request-journey-sql.ts` and is proven against the same mapping.
 */
import type { WorkspacePermission } from "./auth-guard";
import { plannedDay } from "./dates";
import type { RequestStatus } from "./request-lifecycle";
import { canChangeThings } from "./role-rules";
import type { ReleaseFact, ReleaseState } from "./request-release";
import { dueWords, releaseMeasurement, requesterOf } from "./request-release-facts";

/** The person who closes. Read through the release record, which holds the current Requester and its handovers. */
export { requesterOf };

/** What a name reads when the person can't be found: they left the workspace, or were never named. */
export const FORMER_MEMBER = "Former member";

export type JourneyStatus = "open" | "in_progress" | "done" | "measuring" | "closed";
export type JourneyLabel = "Open" | "In progress" | "Done" | "Measuring" | "Closed" | "Closed without a result";

/** The five steps in journey order, with their glossary labels. Use this for filters, columns and pills. */
export const JOURNEY_STATUSES: readonly { status: JourneyStatus; label: JourneyLabel }[] = [
  { status: "open", label: "Open" },
  { status: "in_progress", label: "In progress" },
  { status: "done", label: "Done" },
  { status: "measuring", label: "Measuring" },
  { status: "closed", label: "Closed" },
];

/** What the journey reads from a saved closure (measured or without a result): that it exists, and its release. */
export type SavedClosure = { kind: string; release?: ReleaseFact | null };

/** The saved facts the journey status is derived from. Pass the Request row (or a row-shaped subset). */
export type JourneyFacts = {
  status: RequestStatus;
  releaseState: ReleaseState | null;
  outcomeClosure: SavedClosure | null;
  exceptionClosure: SavedClosure | null;
};

/** The journey facts of a row whose release record and closures may be absent (none saved). */
export function journeyFactsOf(row: {
  status: RequestStatus;
  releaseState?: ReleaseState | null;
  outcomeClosure?: SavedClosure | null;
  exceptionClosure?: SavedClosure | null;
}): JourneyFacts {
  return {
    status: row.status,
    releaseState: row.releaseState ?? null,
    outcomeClosure: row.outcomeClosure ?? null,
    exceptionClosure: row.exceptionClosure ?? null,
  };
}

export type Journey = {
  status: JourneyStatus;
  /** The words to show. A no-result closure reads "Closed without a result" everywhere. */
  label: JourneyLabel;
  /** Closed without a measured result (status is "closed"). */
  withoutResult: boolean;
};

/**
 * A Request's one status. Closure wins over everything; a release only counts once work is Done
 * (the database forbids it earlier); a voided release is no release, so the Request is back at Done.
 */
export function journeyStatus(facts: JourneyFacts): Journey {
  if (facts.outcomeClosure) return { status: "closed", label: "Closed", withoutResult: false };
  if (facts.exceptionClosure) return { status: "closed", label: "Closed without a result", withoutResult: true };
  if (facts.status === "done") {
    return facts.releaseState?.release
      ? { status: "measuring", label: "Measuring", withoutResult: false }
      : { status: "done", label: "Done", withoutResult: false };
  }
  return facts.status === "open"
    ? { status: "open", label: "Open", withoutResult: false }
    : { status: "in_progress", label: "In progress", withoutResult: false };
}

/** A journey already derived elsewhere (the database's journey status column): its words, with "Closed without a result". */
export function journeyOf(status: JourneyStatus, closedWithoutResult: boolean): Journey {
  const withoutResult = status === "closed" && closedWithoutResult;
  return {
    status,
    label: withoutResult ? "Closed without a result" : JOURNEY_STATUSES.find((step) => step.status === status)!.label,
    withoutResult,
  };
}

/** How many days before the measurement due date a Request counts as "due soon" (row tag and filter). */
export const DUE_SOON_DAYS = 3;

/**
 * The row's due tag. Only a Measuring Request has one. `days` is whole UTC days to (or past) the due date,
 * the same count as `releaseMeasurement`, so the tag and the countdown always agree. Overdue is neutral copy;
 * surfaces render every kind in the same warning tone, never an error tone.
 */
export type DueSignal =
  | { kind: "none" }
  | { kind: "due_soon"; days: number; label: string }
  | { kind: "due_today"; days: 0; label: "Due today" }
  | { kind: "overdue"; days: number; label: string };

export function dueSignal(facts: JourneyFacts, now: Date): DueSignal {
  const release = facts.releaseState?.release;
  if (!release || journeyStatus(facts).status !== "measuring") return { kind: "none" };
  const days = releaseMeasurement(release, now)!.days;
  if (days === 0) return { kind: "due_today", days: 0, label: "Due today" };
  if (days < 0) return { kind: "overdue", days: -days, label: dueWords(days) };
  return days <= DUE_SOON_DAYS ? { kind: "due_soon", days, label: dueWords(days) } : { kind: "none" };
}

/** Who is looking. Take `role` and `active` from the live workspace roster, never from the client. */
export type JourneyViewer = {
  id: string;
  role: WorkspacePermission;
  /** An active member of the workspace right now. False when access ended (or the roster can't be read). */
  active: boolean;
};

/** What the reasons need to say about the Requester. */
export type JourneyPeople = {
  /** Shown in reasons: "Only the Requester, <name>, can close this." Use FORMER_MEMBER if unknown. */
  requesterName: string;
  /** Whether the current Requester is still an active Admin or Member. Handover needs this to be false. */
  requesterActive: boolean;
};

export type JourneyAction =
  | "release"
  | "correctRelease"
  | "voidRelease"
  | "close"
  | "closeWithoutResult"
  | "correctClosure"
  | "handover"
  | "followUp";

/**
 * Whether the viewer may take an action now and, when not, why in words to show beside it.
 * `opensOn` (UTC date) is set when the only thing missing is time, so a surface can render the date itself.
 */
/** A refusal other code acts on, so nothing matches on its wording. */
export type RefusalCode = "no_measurable_impact";
export type ActionAvailability =
  | { allowed: true }
  | { allowed: false; reason: string; opensOn?: string; code?: RefusalCode };

export type JourneyActions = Record<JourneyAction, ActionAvailability>;

const ALLOWED = { allowed: true } as const;
const refuse = (reason: string, code?: RefusalCode): ActionAvailability => ({
  allowed: false,
  reason,
  ...(code ? { code } : {}),
});
/** The release the work reached at some point: the current one, or the one recorded on its closure. */
function releasedOnce(facts: JourneyFacts) {
  if (facts.releaseState?.release) return true;
  return Boolean((facts.outcomeClosure ?? facts.exceptionClosure)?.release);
}

/**
 * Every journey action for this viewer, each allowed or refused with its reason. Server actions must refuse
 * exactly what this refuses, so the UI never offers what the server would turn down.
 *
 * Rules: release, correct and void by any active Admin or Member while Done or Measuring and not closed, and
 * release and correct only when the Goal is measured (#309);
 * close, close without a result and corrections by the Requester only; handover by an admin from In progress
 * onwards when the Requester has lost access; a follow-up by any active member once the work was released.
 */
/** Why a role that can't change things (role-rules.ts) has no journey action. */
const READ_ONLY_REASONS: Partial<Record<WorkspacePermission, string>> = {
  viewer: "Viewers can read and comment on this Request but can’t change it.",
};

/**
 * #309: a Request whose Goal is No measurable impact has no measurement window, so it has no release to record or
 * correct. Its Requester closes it without a result ("Can’t be measured"), as before any release.
 */
export const NO_RELEASE_TO_RECORD = "This Request has no measurable impact, so there’s no release to record.";

/** The Request's Goal, as far as the journey needs it: a reason here means No measurable impact. */
export type JourneyGoal = { noMeasurableImpactReason: string | null };

/** Why this viewer can take no journey action at all, or null when their role and membership allow some. */
function viewerRefusal(viewer: Pick<JourneyViewer, "role" | "active">): string | null {
  if (!canChangeThings(viewer.role)) return READ_ONLY_REASONS[viewer.role] ?? "You can’t change this Request.";
  if (!viewer.active) return "Your workspace membership is no longer active.";
  return null;
}

/**
 * Create follow-up Request, by the one rule: any active member once the work was released. It needs only the saved
 * facts and the viewer's role, so the Requests list's row menu asks it directly (#565).
 */
export function followUpAction(
  facts: JourneyFacts,
  viewer: Pick<JourneyViewer, "role" | "active">,
): ActionAvailability {
  const refusal = viewerRefusal(viewer);
  if (refusal) return refuse(refusal);
  return releasedOnce(facts) ? ALLOWED : refuse("Opens once the work is released.");
}

/** The day a Measuring Request's Close Request opens (its result's due date), or null once the result is due. */
export function closeOpensOn(release: ReleaseFact, now: Date): string | null {
  return releaseMeasurement(release, now)!.days > 0 ? release.dueDate : null;
}

export function journeyActions(
  facts: JourneyFacts & JourneyGoal & { createdBy: string },
  viewer: JourneyViewer,
  people: JourneyPeople,
  now: Date,
): JourneyActions {
  const everything = (reason: string): JourneyActions => ({
    release: refuse(reason),
    correctRelease: refuse(reason),
    voidRelease: refuse(reason),
    close: refuse(reason),
    closeWithoutResult: refuse(reason),
    correctClosure: refuse(reason),
    handover: refuse(reason),
    followUp: refuse(reason),
  });
  const refusal = viewerRefusal(viewer);
  if (refusal) return everything(refusal);

  const { status } = journeyStatus(facts);
  const isRequester = requesterOf(facts) === viewer.id;
  const notRequester = (what: string) => refuse(`Only the Requester, ${people.requesterName}, can ${what}.`);
  const closedReason = refuse("This Request is closed.");
  const beforeDone = status === "open" || status === "in_progress";

  // A void only takes back a release, so it needs no measured Goal.
  const releaseAction = (needsRelease: boolean, missing: string, measuredOnly = true): ActionAvailability => {
    if (status === "closed") return closedReason;
    if (measuredOnly && facts.noMeasurableImpactReason) return refuse(NO_RELEASE_TO_RECORD, "no_measurable_impact");
    if (beforeDone) return refuse("Opens once the work is Done.");
    if (needsRelease !== (status === "measuring")) return refuse(missing);
    return ALLOWED;
  };

  const close = (): ActionAvailability => {
    if (status === "closed") return closedReason;
    if (!isRequester) return notRequester("close this");
    if (status !== "measuring") return refuse("Opens once the release is recorded and the result is due.");
    const opensOn = closeOpensOn(facts.releaseState!.release!, now);
    if (opensOn) return { allowed: false, reason: `Opens on ${plannedDay(opensOn, { now })}.`, opensOn };
    return ALLOWED;
  };

  const closeWithoutResult = (): ActionAvailability => {
    if (status === "closed") return closedReason;
    if (!isRequester) return notRequester("close this");
    return status === "open" ? refuse("Opens once the work is picked up.") : ALLOWED;
  };

  const correctClosure = (): ActionAvailability => {
    if (status !== "closed") return refuse("Corrections open once the Request is closed.");
    return isRequester ? ALLOWED : notRequester("add a correction");
  };

  const handover = (): ActionAvailability => {
    if (viewer.role !== "admin") return refuse("Only a workspace admin can hand this over.");
    if (status === "open") return refuse("Handover opens once the work is picked up.");
    if (people.requesterActive) return refuse(`${people.requesterName} still has workspace access.`);
    return ALLOWED;
  };

  return {
    release: releaseAction(false, "The release is already recorded."),
    correctRelease: releaseAction(true, "There is no release to correct yet."),
    voidRelease: releaseAction(true, "There is no release to void yet.", false),
    close: close(),
    closeWithoutResult: closeWithoutResult(),
    correctClosure: correctClosure(),
    handover: handover(),
    followUp: followUpAction(facts, viewer),
  };
}
