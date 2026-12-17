"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/arc/button/button";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { journeyFactsOf, journeyStatus, requesterOf, type JourneyAction } from "@/lib/request-journey";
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
 * (the assignee's), then Close Request (the Requester's). Whoever isn't the one to take it reads who it's waiting on; a
 * Viewer reads that they can't change it. Nobody's permissions change: Status in the side panel and the Journey still
 * offer what they did.
 */
export function nextStep(request: RequestDetail, reader: Reader, people: People): NextStep | null {
  if (reader.readOnly) return { kind: "waiting", line: VIEWER_LINE };
  const { status } = journeyStatus(journeyFactsOf(request));
  if (request.agreementBlocked || status === "open") return { kind: "slot" };
  const assignee = request.assignedTo && !people?.assigneeLeft ? request.assigneeName?.trim() || null : null;
  const isAssignee = request.assignedTo === reader.id;
  const requester = people?.requester.former ? null : (people?.requester.name ?? request.creatorName);
  const isRequester = requesterOf({ ...request, takenOnBy: request.takenOnBy ?? null }) === reader.id;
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
  if (status === "measuring")
    return isRequester
      ? { kind: "jump", action: "close" }
      : { kind: "waiting", line: waitingOn(requester, "record the result") };
  return null;
}

/** Opens the Journey's own form for the action, or brings the Journey into view while its actions load. */
function jumpTo(action: JumpAction) {
  const button = actionButton(action);
  if (button?.dataset.journeyAction === action) {
    button.scrollIntoView({ block: "center" });
    button.click();
    return;
  }
  const heading = document.getElementById("journey-heading");
  heading?.scrollIntoView({ block: "start" });
  heading?.focus({ preventScroll: true });
}

/** On phones the bar has no room for the line, so it sits under the title instead (the stylesheet picks one). */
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
      <p className={styles.waiting} data-detail-waiting="" title={step.line}>
        {step.line}
      </p>
    );
  return (
    <Button size="sm" data-detail-jump={step.action} onClick={() => jumpTo(step.action)}>
      {ACTION_LABELS[step.action]}
    </Button>
  );
}
