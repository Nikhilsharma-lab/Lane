"use client";

import type { MouseEvent, ReactNode } from "react";
import { CalendarClock, CircleAlert } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { plannedDay } from "@/lib/dates";
import { firstName } from "@/lib/name-rules";
import { canChange } from "@/lib/request-access-rules";
import { closeOpensOn, journeyFactsOf, journeyStatus, requesterOf } from "@/lib/request-journey";
import { missingPrd, type PickupBlock } from "@/lib/request-pickup";
import { roleOfFlags } from "@/lib/role-rules";
import { useDetailRequest } from "./detail-context";
import { controlIn, pressEdit } from "./detail-more-actions";
import type { RequestDetail } from "./detail-view";
import { ACTION_LABELS } from "./request-timeline-model-step-actions";
import styles from "./detail-next-step.module.css";

/** A step on the journey, and whose it is: Pick up (anyone who can change Requests), then the assignee's Mark Done and
 * Record release, then the Requester's Close. */
export type Step = "pickUp" | "markDone" | "recordRelease" | "close";

/** What a blocked pickup waits on: the PRD, or the goal's plan (`PickupBlock`'s codes). */
type WaitsOn = PickupBlock["code"];

/** #718 (spec #715): what the bar's slot holds. Only what the reader can do, or whose step it is. */
export type Slot =
  | { kind: "action"; step: Step | "closeWithoutResult" }
  /** Pickup waits on the PRD or the goal, for whoever can fix it (the Requester, an Admin; spec #715, decision 3). */
  | { kind: "fixPickup"; waitsOn: WaitsOn }
  /** The same wait, for everyone else: "Needs a PRD or brief from ‹first name›", "Needs a goal from …". */
  | { kind: "pickupWaits"; waitsOn: WaitsOn; firstName: string | null }
  | { kind: "closeOpens"; date: string }
  /** Someone else's step. No name when nobody is assigned or they have left: "Waiting for someone to …". */
  | { kind: "theirStep"; name: string | null; step: Step }
  | { kind: "none" };

type Reader = { id: string; readOnly?: boolean; isAdmin?: boolean };
type People = Pick<RequestSidePanelData, "requester" | "assigneeLeft"> | null;

/** What a step's line says after the person's first name (the words Nikhil approved on PR #642 and spec #715). */
const PHRASES: Record<Step, string> = {
  pickUp: "pick it up",
  markDone: "mark it Done",
  recordRelease: "record the release",
  close: "close it",
};

/** What pickup waits on, the PRD first when both are missing (decision 3), or null. */
function pickupWaitsOn(request: RequestDetail): WaitsOn | null {
  const block = request.pickupBlockedReason;
  if (!block) return null;
  const prd = { expectedImpact: request.expectedImpact, prdUrl: request.prdUrl ?? null };
  const noPrd = missingPrd({ ...prd, prdAttachmentId: request.prdAttachmentId ?? null });
  return noPrd ? "prd" : block.code;
}

/**
 * #718: the bar's one slot, following the journey: Pick up, then Mark Done and Record release (the assignee's), then
 * Close Request or Close without a result (the Requester's). Whoever's step it isn't reads whose it is; a Viewer reads
 * the same, and "Waiting for someone to pick it up" on an Open Request. A pickup blocked on a PRD or the goal offers
 * the fix to whoever can make it. #699: before the result is due, the Requester reads the day Close opens. Nobody's
 * permissions change: Status and the step's actions after the Activity stream still offer what they did (decision 4).
 */
export function nextStep(request: RequestDetail, reader: Reader, people: People): Slot {
  const { status } = journeyStatus(journeyFactsOf(request));
  if (request.agreementBlocked || status === "closed") return { kind: "none" };
  const acts = !reader.readOnly;
  const assignee = request.assignedTo && !people?.assigneeLeft ? request.assigneeName?.trim() || null : null;
  const requester = people?.requester.former ? null : (people?.requester.name ?? request.creatorName);
  const isAssignee = acts && request.assignedTo === reader.id;
  const isRequester = acts && requesterOf(request) === reader.id;
  const theirs = (name: string | null, step: Step): Slot => ({ kind: "theirStep", name, step });
  if (status === "open") {
    const waitsOn = pickupWaitsOn(request);
    if (!waitsOn) return acts ? { kind: "action", step: "pickUp" } : theirs(null, "pickUp");
    const fixes = canChange({ userId: reader.id, role: roleOfFlags(reader) }, request);
    return fixes
      ? { kind: "fixPickup", waitsOn }
      : { kind: "pickupWaits", waitsOn, firstName: requester ? firstName(requester) : null };
  }
  if (status === "in_progress") return isAssignee ? { kind: "action", step: "markDone" } : theirs(assignee, "markDone");
  if (status === "done" && request.noMeasurableImpactReason)
    return isRequester ? { kind: "action", step: "closeWithoutResult" } : theirs(requester, "close");
  if (status === "done")
    return isAssignee ? { kind: "action", step: "recordRelease" } : theirs(assignee, "recordRelease");
  if (!isRequester) return theirs(requester, "close");
  const now = new Date();
  const opensOn = request.releaseState?.release ? closeOpensOn(request.releaseState.release, now) : null;
  return opensOn ? { kind: "closeOpens", date: plannedDay(opensOn, { now }) } : { kind: "action", step: "close" };
}

/**
 * #699: scrolls only the box that scrolls the target: the reading column, or on a phone, where the column grows with
 * the page, the page's own scroll area. `scrollIntoView` also scrolls every clipped box around it, which moved the
 * whole frame, the bar and the beta note, and opened an empty band under the frame.
 */
export function scrollColumnTo(target: HTMLElement, block: "center" | "start") {
  let scroller = target.parentElement;
  while (scroller) {
    const { overflowY } = getComputedStyle(scroller);
    if ((overflowY === "auto" || overflowY === "scroll") && scroller.scrollHeight > scroller.clientHeight) break;
    scroller = scroller.parentElement;
  }
  if (!scroller) return;
  const offset = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  // At the start, it clears the scroll area's own padding (the pane's header), as scrollIntoView would.
  const inset =
    block === "center"
      ? (scroller.clientHeight - target.offsetHeight) / 2
      : Number.parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
  scroller.scrollTo({ top: scroller.scrollTop + offset - inset });
}

const JUMPS = { recordRelease: "release", close: "close", closeWithoutResult: "closeWithoutResult" } as const;

/** Opens the step's own form for the action, after the Activity stream (#721), or brings Activity into view while its
 * actions load. */
function jumpTo(from: Element, action: (typeof JUMPS)[keyof typeof JUMPS]) {
  const button = controlIn(from, `#activity [data-journey-action="${action}"]`);
  if (button) {
    scrollColumnTo(button, "center");
    button.click();
    return;
  }
  const heading = controlIn(from, "#activity-heading");
  if (!heading) return;
  scrollColumnTo(heading, "start");
  heading.focus({ preventScroll: true });
}

/** "Add PRD or brief": the PRD section's own control, brought into the column's view and focused (#718). */
function addPrd(event: MouseEvent<HTMLButtonElement>) {
  const control = controlIn(event.currentTarget, "#prd-button");
  if (!control) return;
  scrollColumnTo(control, "center");
  control.focus({ preventScroll: true });
}

/** "Finish the goal": Edit Request, the goal's own form, opened on its measurement plan (decision 3). */
function finishGoal(event: MouseEvent<HTMLButtonElement>) {
  pressEdit(event.currentTarget, "Edit Request");
  const focusPlan = () => {
    const plan = document.querySelector<HTMLElement>('[role="dialog"] #intake-expected-impact');
    if (!plan) return false;
    const move = () => {
      scrollColumnTo(plan, "start");
      plan.focus({ preventScroll: true });
    };
    window.setTimeout(move);
    // The dialog and the form give their own first focus (the form once its draft is read), which can land after that
    // (#719's run caught it). Until the person presses anything, or two seconds pass, a focus the page gives outside
    // the plan moves on to the plan again.
    const dialog = plan.closest<HTMLElement>('[role="dialog"]');
    if (!dialog) return true;
    const again = (focus: FocusEvent) => {
      if (!(focus.target instanceof Node && plan.contains(focus.target))) window.setTimeout(move);
    };
    const stop = () => {
      dialog.removeEventListener("focusin", again);
      dialog.removeEventListener("pointerdown", stop, true);
      dialog.removeEventListener("keydown", stop, true);
    };
    dialog.addEventListener("focusin", again);
    dialog.addEventListener("pointerdown", stop, true);
    dialog.addEventListener("keydown", stop, true);
    window.setTimeout(stop, 2000);
    return true;
  };
  if (focusPlan()) return;
  const observer = new MutationObserver(() => {
    if (focusPlan()) observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.setTimeout(() => observer.disconnect(), 10_000);
}

/** The slot's lines, for a step that isn't the reader's to take now; null for a button or nothing. */
function lineOf(slot: Slot): { tone?: "warning"; icon: ReactNode; words: string } | null {
  const alert = <CircleAlert data-icon-size="sm" strokeWidth={1.75} aria-hidden="true" />;
  const from = (what: string, first: string | null) => (first ? `${what} from ${first}` : what);
  if (slot.kind === "pickupWaits")
    return {
      tone: "warning",
      icon: alert,
      words: from(slot.waitsOn === "prd" ? "Needs a PRD or brief" : "Needs a goal", slot.firstName),
    };
  if (slot.kind === "closeOpens")
    return {
      icon: <CalendarClock data-icon-size="sm" strokeWidth={1.75} aria-hidden="true" />,
      words: `Close opens on ${slot.date}`,
    };
  if (slot.kind !== "theirStep") return null;
  const phrase = PHRASES[slot.step];
  if (!slot.name) return { icon: null, words: `Waiting for someone to ${phrase}` };
  return {
    icon: <Avatar name={slot.name} size="sm" className={styles.avatar} aria-hidden="true" />,
    words: `${firstName(slot.name)} to ${phrase}`,
  };
}

function useSlot(people: People) {
  const { request, viewer } = useDetailRequest();
  return nextStep(request, viewer, people);
}

/** Below the 1080px dock width, and in a narrow preview, the bar has no room for the line, so it reads in full under
 * the title instead (the stylesheet picks one). */
export function DetailWaitingLine({ people }: { people: People }) {
  const line = lineOf(useSlot(people));
  if (!line) return null;
  return (
    <p className={styles.under} data-tone={line.tone}>
      {line.icon}
      <span className={styles.words}>{line.words}</span>
    </p>
  );
}

/** The bar's slot: the reader's one filled button, the fix for a blocked pickup, a line, or nothing. */
export function DetailNextStep({ lifecycle, people }: { lifecycle?: ReactNode; people: People }) {
  const slot = useSlot(people);
  const line = lineOf(slot);
  if (line)
    return (
      <p className={styles.line} data-tone={line.tone} data-detail-waiting="">
        {line.icon}
        <span className={styles.words}>{line.words}</span>
      </p>
    );
  if (slot.kind === "fixPickup" && slot.waitsOn === "prd")
    return (
      <Button
        variant="secondary"
        size="sm"
        morph="plain"
        className={styles.fix}
        aria-label="Add PRD or brief"
        onClick={addPrd}
      >
        <CircleAlert strokeWidth={1.75} aria-hidden="true" />
        {/* One box of text: the button sets its children apart, and " or brief" must sit right after "Add PRD". */}
        <span>
          Add PRD<span className={styles.rest}> or brief</span>
        </span>
      </Button>
    );
  if (slot.kind === "fixPickup")
    return (
      <Button variant="secondary" size="sm" morph="plain" className={styles.fix} onClick={finishGoal}>
        <CircleAlert strokeWidth={1.75} aria-hidden="true" />
        Finish the goal
      </Button>
    );
  if (slot.kind !== "action") return null;
  // Pick up and Mark Done are today's lifecycle buttons, kept in one place so the move's guard (#280) holds across it.
  if (slot.step === "pickUp" || slot.step === "markDone") return lifecycle;
  const action = JUMPS[slot.step];
  // On a phone "Close without a result" shows "No result", as "Add PRD or brief" shows "Add PRD", so the code stays
  // whole; "Close" alone would read as Close Request.
  if (action === "closeWithoutResult")
    return (
      <Button
        size="sm"
        data-detail-jump={action}
        aria-label={ACTION_LABELS[action]}
        onClick={(event) => jumpTo(event.currentTarget, action)}
      >
        <span>
          <span className={styles.rest}>{ACTION_LABELS[action]}</span>
          <span className={styles.short}>No result</span>
        </span>
      </Button>
    );
  return (
    <Button size="sm" data-detail-jump={action} onClick={(event) => jumpTo(event.currentTarget, action)}>
      {ACTION_LABELS[action]}
    </Button>
  );
}
