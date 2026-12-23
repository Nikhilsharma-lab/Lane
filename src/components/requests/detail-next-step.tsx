"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/arc/button/button";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { plannedDay } from "@/lib/dates";
import { closeOpensOn, journeyFactsOf, journeyStatus, requesterOf, type JourneyAction } from "@/lib/request-journey";
import { useDetailRequest } from "./detail-context";
import type { RequestDetail } from "./detail-view";
import { actionButton } from "./journey-step-actions";
import { ACTION_LABELS } from "./request-timeline-model-step-actions";
import styles from "./detail.module.css";

/** The journey actions the bar can jump to: the Journey keeps their forms. */
export type JumpAction = Extract<JourneyAction, "release" | "close" | "closeWithoutResult">;

export type NextStep =
  /** Today's lifecycle slot: Pick up (greyed when blocked) or Mark Done. */
  { kind: "slot" } | { kind: "jump"; action: JumpAction } | { kind: "waiting"; line: string };

type Reader = { id: string; readOnly: boolean };
type People = Pick<RequestSidePanelData, "requester" | "assigneeLeft"> | null;

/** The draft lines Nikhil approved on PR #642; "someone" when the person has left or there is nobody (2026-12-15). */
const waitingOn = (name: string | null, step: string) =>
  name ? `Waiting on ${name} to ${step}` : `Waiting for someone to ${step}`;
export const VIEWER_LINE = "You can comment but not change this Request.";

/**
 * #635: the bar's one next step, following the journey: Pick up, then Mark Done (the assignee's), then Record release
 * (the assignee's), then Close Request (the Requester's). Whoever isn't the one to take it reads who it's waiting on;
 * a Viewer reads that they can't change it. Nobody's permissions change: Status in the side panel and the Journey
 * still offer what they did. #699: before the result is due, the Requester reads the day Close Request opens (the
 * Journey's own date) instead of a button the Journey would grey.
 */
export function nextStep(request: RequestDetail, reader: Reader, people: People): NextStep | null {
  if (reader.readOnly) return { kind: "waiting", line: VIEWER_LINE };
  const { status } = journeyStatus(journeyFactsOf(request));
  if (request.agreementBlocked || status === "open") return { kind: "slot" };
  const assignee = request.assignedTo && !people?.assigneeLeft ? request.assigneeName?.trim() || null : null;
  const isAssignee = request.assignedTo === reader.id;
  const requester = people?.requester.former ? null : (people?.requester.name ?? request.creatorName);
  const isRequester = requesterOf(request) === reader.id;
  if (status === "in_progress")
    return isAssignee ? { kind: "slot" } : { kind: "waiting", line: waitingOn(assignee, "mark it Done") };
  if (status === "done" && request.noMeasurableImpactReason)
    return isRequester
      ? { kind: "jump", action: "closeWithoutResult" }
      : { kind: "waiting", line: waitingOn(requester, "close it") };
  if (status === "done")
    return isAssignee
      ? { kind: "jump", action: "release" }
      : { kind: "waiting", line: waitingOn(assignee, "record the release") };
  if (status === "measuring" && !isRequester)
    return { kind: "waiting", line: waitingOn(requester, "record the result") };
  if (status === "measuring") {
    const now = new Date();
    const opensOn = request.releaseState?.release ? closeOpensOn(request.releaseState.release, now) : null;
    return opensOn
      ? { kind: "waiting", line: `Close opens on ${plannedDay(opensOn, { now })}` }
      : { kind: "jump", action: "close" };
  }
  return null;
}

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

/** Below the 1080px dock width, and in a narrow preview, the bar has no room for the line, so it sits under the title
 * instead (the stylesheet picks one). */
export function DetailWaitingLine({ people }: { people: People }) {
  const { request, viewer } = useDetailRequest();
  const step = nextStep(request, { id: viewer.id, readOnly: Boolean(viewer.readOnly) }, people);
  return step?.kind === "waiting" ? <p className={styles.waitingLine}>{step.line}</p> : null;
}

/** The bar's action slot: today's lifecycle buttons, a jump into the Journey, or one quiet line. */
export function DetailNextStep({ slot, people }: { slot?: ReactNode; people: People }) {
  const { request, viewer } = useDetailRequest();
  const step = nextStep(request, { id: viewer.id, readOnly: Boolean(viewer.readOnly) }, people);
  if (!step) return null;
  if (step.kind === "slot") return slot;
  if (step.kind === "waiting")
    return (
      <p className={styles.waiting} data-detail-waiting="">
        {step.line}
      </p>
    );
  return (
    <Button size="sm" data-detail-jump={step.action} onClick={() => jumpTo(step.action)}>
      {ACTION_LABELS[step.action]}
    </Button>
  );
}
