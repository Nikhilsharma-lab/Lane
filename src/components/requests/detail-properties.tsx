"use client";

import type { MouseEvent, ReactNode } from "react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { RequestStatusControl } from "./request-status-control";
import { StatusGlyph } from "./status-glyph";
import { RequestPriorityPicker } from "./request-priority-picker";
import { ProjectMarker } from "@/components/projects/project-marker";
import { LabelDot, useRequestLabels } from "./request-labels";
import { REQUEST_PRIORITY_LABELS, type RequestPriority } from "@/lib/request-constants";
import Link from "@/components/link";
import type { RequestRef } from "@/lib/data/request-side-panel";
import { plannedDay } from "@/lib/dates";
import { formatRequestCode } from "@/lib/request-code";
import { availableMove, canEditRequest, type LifecycleMove } from "@/lib/request-lifecycle";
import { journeyFactsOf, journeyStatus, type Journey } from "@/lib/request-journey";
import { releaseMeasurement } from "@/lib/request-release-facts";
import { useDueNow } from "./use-due-now";
import { useDetailRequest } from "./detail-context";
import { useListAnnouncer } from "./list-announcer";
import { useRequestMoves } from "./request-moves";
import { useRequestNavigation } from "./request-navigation";
import { PriorityGlyph } from "./row-presentation";
import type { RequestComment } from "./detail-view";
import { usePendingComments } from "./pending-mutations-provider";
import { scrollColumnTo } from "./detail-next-step";
import avatarStyles from "./request-picker-avatar.module.css";
import panelStyles from "./detail-side-panel.module.css";
import styles from "./detail.module.css";

/** "In progress, High priority" or "Open, No priority": the meta line's controls' name (plan item 2.5; #133).
 * Priority shows at every status; it can be changed only while Open (#281, B33). */
export function stateLineText(journey: Journey, priority: RequestPriority | null) {
  const facts = [
    journey.label,
    ...(priority ? [priority === "none" ? "No priority" : `${REQUEST_PRIORITY_LABELS[priority]} priority`] : []),
  ];
  return facts.join(", ");
}

/** The Request's one journey status (#133), read through the journey module. The meta line counts down (#719); the
 * side panel has no due tag since spec #715 (#720). */
function useDetailJourney() {
  const { request } = useDetailRequest();
  return { journey: journeyStatus(journeyFactsOf(request)) };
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

/** The meta line's Status and Priority controls below the dock (#719); Viewers read both as text. */
function usePropertyControls() {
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
    // The menu hands focus back to its trigger, but a move that leaves none
    // (Mark Done) unmounts that trigger with it. Focus then goes to the title,
    // as the strip's slot does.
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

/** An empty value in words, in the secondary ink, so it never looks like a button (spec #715). */
function Empty({ children }: { children: ReactNode }) {
  return <span className={panelStyles.empty}>{children}</span>;
}

/**
 * Spec #715 (#689, #720): the side panel's "This Request" list: Priority, Assignee, Project and Labels, each its glyph
 * and text, an empty one in words. Priority is the one value the panel changes: a quiet menu while Open for whoever
 * can change the Request, text after and for a Viewer (#281, B33: it never vanishes). No Status, due tag or Submitted:
 * the meta line says the stage and its countdown, the Requester's card the day it was filed.
 */
export function DetailProperties() {
  const { request, viewer } = useDetailRequest();
  const { setPriority } = useDetailMoves();
  const labels = useRequestLabels(request);
  const priority = request.priority;
  const priorityText = REQUEST_PRIORITY_LABELS[priority];
  const assignee = request.assignedTo ? request.assigneeName?.trim() || "Unknown member" : null;
  return (
    <dl className={panelStyles.properties}>
      <Row label="Priority" data-detail-priority="" data-priority={priority}>
        {canEditRequest(request, viewer) ? (
          <RequestPriorityPicker
            quiet
            className={panelStyles.valueButton}
            value={priority}
            onChange={setPriority}
            disabled={false}
          />
        ) : (
          <Value
            icon={
              <span className={styles.priorityGlyph} data-priority={priority}>
                <PriorityGlyph priority={priority} />
              </span>
            }
          >
            {priority === "none" ? <Empty>{priorityText}</Empty> : priorityText}
          </Value>
        )}
      </Row>
      <Row label="Assignee">
        {assignee ? (
          <Value icon={<Avatar name={assignee} size="sm" className={styles.avatar} aria-hidden="true" />}>
            {assignee}
          </Value>
        ) : (
          // Nobody yet: the list's dashed circle in the avatar's place (spec #715).
          <Value icon={<span className={`${avatarStyles.nobody} ${panelStyles.nobody}`} aria-hidden="true" />}>
            <Empty>No one yet</Empty>
          </Value>
        )}
      </Row>
      <Row label="Project">
        <Value icon={<ProjectMarker projectId={request.projectId} />}>
          {request.projectId ? (request.projectName ?? "Unavailable Project") : <Empty>No Project</Empty>}
        </Value>
      </Row>
      <Row label="Labels">
        {labels.length ? (
          <span className={panelStyles.labels}>
            {labels.map((label) => (
              <Value key={label.id} icon={<LabelDot colour={label.colour} />}>
                {label.name}
              </Value>
            ))}
          </span>
        ) : (
          <Empty>None</Empty>
        )}
      </Row>
    </dl>
  );
}

/** "2 comments": the meta line's jump to the Activity stream (#598, from Reader; #721), which also takes focus;
 * nothing at none. It scrolls only the column (#699). */
function CommentsJump({ comments }: { comments: RequestComment[] }) {
  const { request } = useDetailRequest();
  const count = usePendingComments(request.id, comments).length;
  if (!count) return null;
  const jump = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const heading = event.currentTarget.closest("[data-detail]")?.querySelector<HTMLElement>("#activity-heading");
    if (!heading) return;
    event.preventDefault();
    scrollColumnTo(heading, "start");
    heading.focus({ preventScroll: true });
  };
  return (
    <MetaPart>
      <a
        href="#activity"
        className={styles.metaLink}
        data-detail-meta="comments"
        data-detail-comments-jump=""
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
      <span className={styles.metaStage} data-detail-meta="stage" data-status={journey.status}>
        {journey.label} {countdownWords}
      </span>
      <div
        className={styles.compactProperties}
        role="group"
        aria-label={`Properties: ${stateLineText(journey, request.priority)}`}
        data-detail-meta-controls=""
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
