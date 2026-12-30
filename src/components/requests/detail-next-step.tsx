"use client";

import type { MouseEvent, ReactNode } from "react";
import { CalendarClock, CircleAlert } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { plannedDay } from "@/lib/dates";
import { canChange } from "@/lib/request-access-rules";
import { closeOpensOn, journeyFactsOf, journeyStatus, requesterOf, type JourneyAction } from "@/lib/request-journey";
import { missingPrd } from "@/lib/request-pickup";
import { roleOfFlags } from "@/lib/role-rules";
import { useDetailRequest, type DetailViewer } from "./detail-context";
import type { RequestDetail } from "./detail-view";
import { actionButton } from "./journey-step-actions";
import { ACTION_LABELS } from "./request-timeline-model-step-actions";
import styles from "./detail.module.css";

/** The journey actions the bar can jump to: the Journey keeps their forms. */
export type JumpAction = Extract<JourneyAction, "release" | "close" | "closeWithoutResult">;

/** A step on the journey, as the bar names it. */
type Step = "pickUp" | "markDone" | "recordRelease" | "close";

/**
 * #718 (spec #715, "The action bar"): what the bar's one slot holds for this reader now. It never holds a button the
 * reader can't press.
 */
export type Slot =
  /** Your step's one filled button. Pick up and Mark Done are the lifecycle slot; the rest open the Journey's form. */
  | { kind: "action"; step: Step | "closeWithoutResult" }
  /** Pickup waits on a PRD (or, decision 3 of 2026-12-25, an unfinished goal) and the reader can add it. */
  | { kind: "addPrd" }
  | { kind: "finishGoal" }
  /** The same blocker, for everyone else, with the Requester's first name. */
  | { kind: "needsPrd"; firstName: string | null }
  | { kind: "needsGoal"; firstName: string | null }
  /** The Requester's close waits on the due date. */
  | { kind: "closeOpens"; date: string }
  /** Someone else's step: who (null when nobody is named or they have left) and what. */
  | { kind: "theirStep"; person: string | null; step: Step }
  /** Closed. */
  | { kind: "none" };

type People = Pick<RequestSidePanelData, "requester" | "assigneeLeft"> | null;

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || null;

/** Today's step words (PR #642), after the person's first name or "Waiting for someone to". */
const STEP_WORDS: Record<Step, string> = {
  pickUp: "pick it up",
  markDone: "mark it Done",
  recordRelease: "record the release",
  close: "close it",
};

/**
 * #635, #718: the bar's one slot, following the journey. Pick up while Open (anyone who may change Requests), then Mark
 * Done and Record release (the assignee's), then Close Request or Close without a result (the Requester's). Pickup
 * blocked on a PRD or a goal offers the fix to whoever can make it (the Requester, an Admin), and tells everyone else
 * whose it is; the PRD comes first. Before the result is due the Requester reads when closing opens (#699). Anyone
 * else reads whose step it is; a Viewer on an Open Request reads that it waits for someone to pick it up. Nobody's
 * permissions change: Status in the side panel and the Journey still offer what they did.
 */
export function nextStep(request: RequestDetail, reader: DetailViewer, people: People, now = new Date()): Slot {
  const { status } = journeyStatus(journeyFactsOf(request));
  if (request.agreementBlocked || status === "closed") return { kind: "none" };
  const acts = !reader.readOnly;
  const assignee = request.assignedTo && !people?.assigneeLeft ? request.assigneeName?.trim() || null : null;
  const requester = people?.requester.former ? null : (people?.requester.name ?? request.creatorName);
  const isAssignee = acts && request.assignedTo === reader.id;
  const isRequester = acts && requesterOf(request) === reader.id;
  const theirs = (person: string | null, step: Step): Slot => ({ kind: "theirStep", person, step });
  if (status === "open") {
    const blocked = request.pickupBlockedReason;
    if (blocked) {
      const prd =
        blocked.code === "prd" ||
        missingPrd({
          expectedImpact: request.expectedImpact,
          prdUrl: request.prdUrl ?? null,
          prdAttachmentId: request.prdAttachmentId ?? null,
        });
      const fixes = canChange({ userId: reader.id, role: roleOfFlags(reader) }, request);
      if (fixes) return { kind: prd ? "addPrd" : "finishGoal" };
      return { kind: prd ? "needsPrd" : "needsGoal", firstName: firstName(requester) };
    }
    return acts ? { kind: "action", step: "pickUp" } : theirs(null, "pickUp");
  }
  if (status === "in_progress") return isAssignee ? { kind: "action", step: "markDone" } : theirs(assignee, "markDone");
  if (status === "done" && request.noMeasurableImpactReason)
    return isRequester ? { kind: "action", step: "closeWithoutResult" } : theirs(requester, "close");
  if (status === "done")
    return isAssignee ? { kind: "action", step: "recordRelease" } : theirs(assignee, "recordRelease");
  if (!isRequester) return theirs(requester, "close");
  const opensOn = request.releaseState?.release ? closeOpensOn(request.releaseState.release, now) : null;
  return opensOn ? { kind: "closeOpens", date: plannedDay(opensOn, { now }) } : { kind: "action", step: "close" };
}

/** The steps whose form the Journey holds; Pick up and Mark Done are the lifecycle slot's own buttons. */
const JUMPS: Partial<Record<Extract<Slot, { kind: "action" }>["step"], JumpAction>> = {
  recordRelease: "release",
  close: "close",
  closeWithoutResult: "closeWithoutResult",
};

/**
 * #699: scrolls only the box that scrolls the target: the reading column, or on a phone, where the column grows with
 * the page, the page's own scroll area. `scrollIntoView` also scrolls every clipped box around it, which moved the
 * whole frame, the bar and the beta note, and opened an empty band under the frame.
 */
function scrollColumnTo(target: HTMLElement, block: "center" | "start") {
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

/** Opens the Journey's own form for the action, or brings the Journey into view while its actions load. */
function jumpTo(action: JumpAction) {
  const button = actionButton(action);
  if (button?.dataset.journeyAction === action) {
    scrollColumnTo(button, "center");
    button.click();
    return;
  }
  const heading = document.getElementById("journey-heading");
  if (!heading) return;
  scrollColumnTo(heading, "start");
  heading.focus({ preventScroll: true });
}

/** #718: "Add PRD or brief" brings the PRD section's own button into the column's view and focuses it. */
function focusPrdControl(event: MouseEvent<HTMLElement>) {
  const control = event.currentTarget.closest("[data-detail]")?.querySelector<HTMLElement>("#prd-button");
  if (!control) return;
  scrollColumnTo(control, "center");
  control.focus({ preventScroll: true });
}

/** "Finish the goal" opens Edit Request, where the goal is edited: the bar keeps its trigger unseen (detail-strip.tsx). */
function openGoalEditor(event: MouseEvent<HTMLElement>) {
  event.currentTarget
    .closest('[data-slot="page-strip"]')
    ?.querySelector<HTMLElement>('[data-detail-bar-edit] [aria-label="Edit Request"]')
    ?.click();
}

/** A slot that reads as a line: its words, and its icon or the person's avatar. Null for one that is a button. */
function slotLine(slot: Slot): { words: string; icon?: ReactNode; warning?: boolean } | null {
  const blocker = { icon: <CircleAlert strokeWidth={1.75} aria-hidden="true" />, warning: true };
  if (slot.kind === "needsPrd")
    return { ...blocker, words: `Needs a PRD or brief${slot.firstName ? ` from ${slot.firstName}` : ""}` };
  if (slot.kind === "needsGoal")
    return { ...blocker, words: `Needs a goal${slot.firstName ? ` from ${slot.firstName}` : ""}` };
  if (slot.kind === "closeOpens")
    return { words: `Close opens on ${slot.date}`, icon: <CalendarClock strokeWidth={1.75} aria-hidden="true" /> };
  if (slot.kind !== "theirStep") return null;
  const name = slot.person ? firstName(slot.person) : null;
  if (!slot.person || !name) return { words: `Waiting for someone to ${STEP_WORDS[slot.step]}` };
  return {
    words: `${name} to ${STEP_WORDS[slot.step]}`,
    icon: <Avatar name={slot.person} size="sm" className={styles.slotAvatar} aria-hidden="true" />,
  };
}

function SlotLine({ slot, className }: { slot: Slot; className: string }) {
  const line = slotLine(slot);
  if (!line) return null;
  return (
    <p className={[className, line.warning && styles.slotWarning].filter(Boolean).join(" ")}>
      {line.icon}
      <span>{line.words}</span>
    </p>
  );
}

function useSlot(people: People) {
  const { request, viewer } = useDetailRequest();
  return nextStep(request, viewer, people);
}

/** Below the 1080px dock width, and in a narrow preview, the bar has no room for a line, so it reads in full under the
 * title instead (the stylesheet picks one). The slot's buttons stay in the bar. */
export function DetailWaitingLine({ people }: { people: People }) {
  return <SlotLine slot={useSlot(people)} className={styles.waitingLine} />;
}

/** The bar's one slot (#718): your step's filled button, the fix for a blocked pickup, or one line. */
export function DetailNextStep({ slot: lifecycle, people }: { slot?: ReactNode; people: People }) {
  const slot = useSlot(people);
  if (slot.kind === "none") return null;
  let held: ReactNode;
  if (slot.kind === "action") {
    const jump = JUMPS[slot.step];
    held = jump ? (
      <Button
        size="sm"
        data-detail-jump={jump}
        // The visible label may shorten on a phone (below); the name stays whole.
        aria-label={jump === "closeWithoutResult" ? ACTION_LABELS[jump] : undefined}
        onClick={() => jumpTo(jump)}
      >
        {jump === "closeWithoutResult" ? (
          // Nikhil, 2026-12-30: at 390 the whole label leaves the Request's code no room, so it reads "Close".
          <span>
            Close<span className={styles.slotLabelMore}> without a result</span>
          </span>
        ) : (
          ACTION_LABELS[jump]
        )}
      </Button>
    ) : (
      lifecycle
    );
  } else if (slot.kind === "addPrd") {
    held = (
      <Button
        variant="secondary"
        size="sm"
        className={styles.slotFix}
        aria-label="Add PRD or brief"
        onClick={focusPrdControl}
      >
        <CircleAlert strokeWidth={1.75} aria-hidden="true" />
        {/* At 390 "or brief" gives way before the Request's code does; the name stays whole. */}
        <span>
          Add PRD<span className={styles.slotLabelMore}> or brief</span>
        </span>
      </Button>
    );
  } else if (slot.kind === "finishGoal") {
    held = (
      <Button variant="secondary" size="sm" className={styles.slotFix} onClick={openGoalEditor}>
        <CircleAlert strokeWidth={1.75} aria-hidden="true" />
        Finish the goal
      </Button>
    );
  } else held = <SlotLine slot={slot} className={styles.waiting} />;
  return (
    <div className={styles.slot} data-bar-slot="">
      {held}
    </div>
  );
}
