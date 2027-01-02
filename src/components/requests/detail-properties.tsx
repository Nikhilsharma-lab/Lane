"use client";

import type { MouseEvent, ReactNode } from "react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { RequestStatusControl } from "./request-status-control";
import { StatusGlyph } from "./status-glyph";
import { LocalTime } from "./local-time";
import { RequestPriorityPicker } from "./request-priority-picker";
import { ProjectMarker } from "@/components/projects/project-marker";
import { RequestLabels } from "./request-labels";
import { REQUEST_PRIORITY_LABELS, type RequestPriority } from "@/lib/request-constants";
import Link from "@/components/link";
import type { RequestRef } from "@/lib/data/request-side-panel";
import { plannedDay } from "@/lib/dates";
import { formatRequestCode } from "@/lib/request-code";
import { availableMove, canEditRequest, type LifecycleMove } from "@/lib/request-lifecycle";
import { dueSignal, journeyFactsOf, journeyStatus, type DueSignal, type Journey } from "@/lib/request-journey";
import { releaseMeasurement } from "@/lib/request-release-facts";
import { DueTag, useDueNow } from "./due-tag";
import { useDetailRequest } from "./detail-context";
import { useListAnnouncer } from "./list-announcer";
import { useRequestMoves } from "./request-moves";
import { useRequestNavigation } from "./request-navigation";
import { PriorityGlyph } from "./row-presentation";
import type { RequestComment } from "./detail-view";
import { usePendingComments } from "./pending-mutations-provider";
import styles from "./detail.module.css";

/** "In progress, High priority", "Open, No priority" or "Measuring, Due in 3 days, High priority": the state line's name
 * (plan item 2.5; #133). Priority shows at every status; it can be changed only while Open (#281, B33). */
export function stateLineText(journey: Journey, priority: RequestPriority | null, due: DueSignal) {
  const facts = [
    journey.label,
    ...(due.kind === "none" ? [] : [due.label]),
    ...(priority ? [priority === "none" ? "No priority" : `${REQUEST_PRIORITY_LABELS[priority]} priority`] : []),
  ];
  return facts.join(", ");
}

/**
 * The Request's one journey status and due tag (#133), read through the journey module. The due tag shows in
 * the peek's panel only (#127): the meta line counts down on the page and in the preview (#719), as the timeline's
 * Measuring step does on both until #721.
 */
export function detailJourney(
  request: Parameters<typeof journeyFactsOf>[0],
  now: Date,
  { peek }: { peek: boolean },
): { journey: Journey; due: DueSignal } {
  const facts = journeyFactsOf(request);
  return { journey: journeyStatus(facts), due: peek ? dueSignal(facts, now) : { kind: "none" } };
}

function useDetailJourney() {
  const { request, peek } = useDetailRequest();
  return detailJourney(request, useDueNow(), { peek });
}

/** The Status and Priority moves, the same ones the strip and the list run. */
function useDetailMoves() {
  const { orgId, viewer, request, name } = useDetailRequest();
  const announce = useListAnnouncer();
  const moves = useRequestMoves({ orgId, announce });
  return {
    move: (kind: "pick-up" | "done") =>
      moves.move({ id: request.id, name, reviewState: request.reviewState }, kind, {
        // Pick up names the viewer as Assignee in the same frame; the status decides when the patch clears.
        assignee: kind === "pick-up" ? { id: viewer.id, name: viewer.name } : undefined,
      }),
    setPriority: (priority: RequestPriority) => {
      if (priority !== request.priority) void moves.setPriority(request.id, priority);
    },
  };
}

function Row({
  label,
  children,
  ...props
}: { label: string; children: ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <div className={styles.propertyRow}>
      <dt>{label}</dt>
      <dd {...props}>{children}</dd>
    </div>
  );
}

/** Read-only value with its glyph, for a Viewer or a Request with no move left. The text wraps; the glyph stays on its first line. */
function Value({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className={styles.propertyValue}>
      <span className={styles.propertyIcon}>{icon}</span>
      <span className={styles.propertyText}>{children}</span>
    </span>
  );
}

/**
 * Plan item 2.5: the property panel. Status (its one allowed move, members
 * only) is the first group, where alignment and outcome rows will later
 * insert; then Priority (editable by members), Assignee, Project, Type and
 * Submitted. Viewers see every row as text. `inSheet` renders the phone's
 * Properties sheet: a modal dialog traps focus and pointer events, so its
 * Status and Priority use Radix-layered Arc menus instead of the list's
 * context menu.
 */
function usePropertyControls(inSheet = false) {
  const { deferFocus } = useRequestNavigation();
  const { request, viewer } = useDetailRequest();
  const { move: runMove, setPriority } = useDetailMoves();
  const { journey } = useDetailJourney();
  const status = request.status;
  const priority = request.priority;
  const move = availableMove(
    { status, agreementBlocked: request.agreementBlocked, pickupBlockedReason: request.pickupBlockedReason },
    { readOnly: viewer.readOnly },
  );
  const priorityText = REQUEST_PRIORITY_LABELS[priority];
  const priorityGlyph = (
    <span className={styles.priorityGlyph} data-priority={priority}>
      <PriorityGlyph priority={priority} />
    </span>
  );
  const selectMove = (kind: LifecycleMove) => {
    void runMove(kind);
    if (inSheet) return;
    // The menu hands focus back to its trigger, but a move that leaves none
    // (Mark Done) unmounts that trigger with it. Focus then goes to the title,
    // as the strip's slot does. In the sheet the dialog keeps focus.
    deferFocus(() => {
      const active = document.activeElement;
      if (!active || active === document.body) document.getElementById("request-title")?.focus({ preventScroll: true });
    });
  };

  // Decision 2026-10-21 (critique 2.5): a value this viewer cannot change reads as plain glyph and text, like
  // Assignee and Project; only a control that opens something keeps the chip.
  // A pickup that isn't ready is said by the bar's slot and the PRD or Goal section (#718, #719), so Status offers no
  // move then.
  const statusControl =
    move && !move.blockedReason ? (
      <RequestStatusControl journey={journey} move={move} onMove={selectMove} className={styles.propertyButton} />
    ) : (
      <Value icon={<StatusGlyph status={journey.status} />}>{journey.label}</Value>
    );

  // Whoever can change the Request sets its priority.
  const priorityControl = !canEditRequest(request, viewer) ? (
    <Value icon={priorityGlyph}>{priorityText}</Value>
  ) : (
    <RequestPriorityPicker className={styles.propertyButton} value={priority} onChange={setPriority} disabled={false} />
  );

  return { statusControl, priorityControl };
}

export function DetailProperties({ inSheet = false }: { inSheet?: boolean }) {
  const { request } = useDetailRequest();
  const { statusControl, priorityControl } = usePropertyControls(inSheet);
  const { journey, due } = useDetailJourney();
  const priority = request.priority;
  const assignee = request.assignedTo ? request.assigneeName?.trim() || "Unknown member" : null;
  return (
    <div className={styles.properties}>
      <dl className={styles.propertyGroup}>
        {/* Sketch reservation (2026-10-11): Alignment and Outcome rows insert after Status, in this group. Nothing renders for them in Phase 2. */}
        {/* #133: a Measuring Request's due tag sits beside its status, in words, in the warning tone. */}
        <Row label="Status" data-detail-status="" data-status={journey.status}>
          {statusControl}
          <DueTag signal={due} />
        </Row>
      </dl>
      <dl className={styles.propertyGroup}>
        {/* #281 (B33): Priority never vanishes. It's a menu while Open (canEditRequest) and text from In progress on, Done and Closed included. */}
        <Row label="Priority" data-detail-priority="" data-priority={priority}>
          {priorityControl}
        </Row>
        <Row label="Assignee">
          {assignee ? (
            <Value icon={<Avatar name={assignee} size="sm" className={styles.avatar} aria-hidden="true" />}>
              {assignee}
            </Value>
          ) : (
            <span className={styles.propertyMuted}>No one yet</span>
          )}
        </Row>
        <Row label="Project">
          <Value icon={<ProjectMarker projectId={request.projectId} />}>
            {request.projectId ? (request.projectName ?? "Unavailable Project") : "No Project"}
          </Value>
        </Row>
        <Row label="Labels">
          <RequestLabels request={request} />
        </Row>
        <Row label="Submitted">
          <span className={styles.propertyText}>
            {request.creatorName ?? "Unknown member"}, <LocalTime iso={new Date(request.createdAt).toISOString()} />
          </span>
        </Row>
      </dl>
    </div>
  );
}

/** "2 comments": the meta line's jump to the comments (#598, from Reader), which also takes focus; nothing at none. */
function CommentsJump({ comments }: { comments: RequestComment[] }) {
  const { request } = useDetailRequest();
  const count = usePendingComments(request.id, comments).length;
  if (!count) return null;
  const jump = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const heading = document.getElementById("conversation-heading");
    if (!heading) return;
    event.preventDefault();
    heading.scrollIntoView({ block: "start" });
    heading.focus({ preventScroll: true });
  };
  return (
    <MetaPart>
      <a
        href="#conversation"
        className={styles.metaLink}
        data-detail-meta="comments"
        data-detail-conversation-jump=""
        onClick={jump}
      >
        {count === 1 ? "1 comment" : `${count} comments`}
      </a>
    </MetaPart>
  );
}

/** A part after the stage, with the dot that sets it apart kept on its line. */
function MetaPart({ children }: { children: ReactNode }) {
  return (
    <span className={styles.metaPart}>
      <span aria-hidden="true">·</span>
      {children}
    </span>
  );
}

/**
 * #719 (spec #715): the line under the title, in the secondary ink at the small size: the stage, the comment count
 * when there are comments, and "Follow-up of ‹code› ‹title›" at every width. While the side panel isn't docked (below
 * the 1080px dock width, or folded) the stage is today's Status control with Priority beside it, editable as in the
 * panel; docked it is text, and the panel holds them.
 */
export function DetailMetaLine({
  comments,
  followUpOf,
}: {
  comments: RequestComment[];
  followUpOf: RequestRef | null;
}) {
  const { request } = useDetailRequest();
  const { statusControl, priorityControl } = usePropertyControls();
  const { journey } = useDetailJourney();
  const countdown = measuringCountdown(request, journey, useDueNow());
  const countdownWords = countdown && (
    <span className={styles.metaCountdown}>
      until {countdown.until} · <span data-tone={countdown.overdue ? "warning" : undefined}>{countdown.due}</span>
    </span>
  );
  return (
    <div className={styles.metaLine} data-detail-meta-line="">
      <span className={styles.metaStage} data-detail-meta="stage">
        {journey.label} {countdownWords}
      </span>
      <div
        className={styles.compactProperties}
        role="group"
        aria-label={`Properties: ${stateLineText(journey, request.priority, { kind: "none" })}`}
        data-detail-meta-controls=""
        data-detail-state-line=""
      >
        {statusControl}
        {countdownWords}
        {priorityControl}
      </div>
      <CommentsJump comments={comments} />
      {followUpOf && (
        <MetaPart>
          <Link href={`/requests/${followUpOf.id}`} className={styles.metaLink} data-detail-meta="follow-up">
            Follow-up of {formatRequestCode(followUpOf.requestNumber)} {followUpOf.title}
          </Link>
        </MetaPart>
      )}
    </div>
  );
}

/** A Measuring Request's countdown: "until 1 Nov" and "due in 3 days", "due today" or "overdue 2 days". */
function measuringCountdown(request: Parameters<typeof journeyFactsOf>[0], journey: Journey, now: Date) {
  const release = request.releaseState?.release;
  if (journey.status !== "measuring" || !release) return null;
  const { days, label } = releaseMeasurement(release, now)!;
  return { until: plannedDay(release.dueDate, { now }), due: label.toLowerCase(), overdue: days < 0 };
}
