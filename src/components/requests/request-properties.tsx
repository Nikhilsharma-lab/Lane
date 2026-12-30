"use client";

import Link from "@/components/link";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { rowJourney, type OverviewRequest } from "@/lib/request-overview";
import { LabelDot, useRequestLabels } from "./request-labels";
import { statusOfJourney } from "./tasks/statuses";
import { projectToneForId } from "@/lib/project-tone";
import { ProjectMarker } from "@/components/projects/project-marker";
import styles from "./request-rows.module.css";
import avatarStyles from "./request-picker-avatar.module.css";
import buttonStyles from "@/components/arc/button/button.module.css";
import { requestListHref } from "@/lib/request-workspace";
import { useRequestListContext } from "./list-view-state";
import { isSameTabRequestLink, useRequestNavigation } from "./request-navigation";
import { useRequestRowPresentation } from "./row-presentation";
import { momentLabel, zoneFreeDay } from "@/lib/dates";
import { LocalTime, useInBrowser } from "./local-time";

export type RequestPropertyKey = "status" | "project" | "pickedUpBy" | "createdAt" | "requestType" | "requester";

/** The open Project's Requests, in the list's current status view. Read when the popover opens, so a view change
 * never re-renders the rows (#296). */
function ProjectRequestsLink({ projectId }: { projectId?: string | null }) {
  const { status } = useRequestListContext();
  const navigation = useRequestNavigation();
  // #275: through the list's navigation, so the list keeps its order, grouping and folds (each group back at its first 25).
  return (
    <Link
      href={requestListHref(status, projectId ?? "none")}
      className={`${buttonStyles.button} ${buttonStyles.secondary} ${buttonStyles.sm}`}
      onClick={(event) => {
        if (!isSameTabRequestLink(event)) return;
        event.preventDefault();
        navigation.filterList({ project: projectId ?? "none" });
      }}
    >
      {projectId ? "View Project Requests" : "View Requests without a Project"}
    </Link>
  );
}

/** "Robin Requester": who the Request is for, as the side panel's card names them (#636), else whoever filed it. */
export const requesterOf = (request: OverviewRequest) =>
  (request.requesterName ?? request.creatorName)?.trim() || "Unknown member";

/** A row's saved properties, each opening a popover with its name and value. Lifecycle actions remain in Request
 * detail. Spec #715 (#716): plain text and glyphs, never a bordered chip; labels are dots, named in the tooltip. */
export function RequestProperty({
  request,
  property,
  tabIndex,
}: {
  request: OverviewRequest;
  property: RequestPropertyKey;
  /** Plan item 2.4: -1 inside a Request row, whose row is the one tab stop. Standalone triggers keep the Tab order. */
  tabIndex?: number;
}) {
  const labels = useRequestLabels(request);
  const compact = Boolean(useRequestRowPresentation());
  const journey = rowJourney(request);
  const status = statusOfJourney(journey);
  // The viewer's day once in the browser; the server and the hydrating render share the zone-free label (critique 2.4).
  // Only the Submitted cell names it: every cell of every row renders on a view change (#296).
  const live = useInBrowser();
  const submitted =
    property !== "createdAt" ? "" : live ? momentLabel(request.createdAt) : zoneFreeDay(request.createdAt);
  const pickerName = request.assignedTo ? request.assigneeName?.trim() || "Unknown member" : "Unassigned";
  const names = labels.map((label) => label.name).join(", ");
  const values: Record<RequestPropertyKey, { label: string; value: string }> = {
    status: { label: "Status", value: status.label },
    project: {
      label: "Project",
      value: request.projectName ?? (request.projectId ? "Unavailable Project" : "No Project"),
    },
    pickedUpBy: { label: "Assignee", value: pickerName },
    createdAt: { label: "Submitted", value: submitted },
    requestType: { label: "Labels", value: names || "No labels" },
    requester: { label: "Requester", value: requesterOf(request) },
  };
  const item = values[property];
  const shown =
    property === "requestType" ? (
      <span className={styles.labelDots}>
        {labels.map((label) => (
          <LabelDot key={label.id} colour={label.colour} />
        ))}
      </span>
    ) : property === "createdAt" && compact ? (
      <LocalTime className={styles.submittedDate} iso={request.createdAt} year={false} />
    ) : property === "pickedUpBy" ? (
      request.assignedTo ? (
        <Avatar
          name={pickerName}
          size="sm"
          className={avatarStyles.avatar}
          data-avatar-tone={compact ? projectToneForId(request.assignedTo) : undefined}
          aria-hidden="true"
        />
      ) : (
        // Nobody yet: a dashed circle in the avatar's place, at its size (spec #715).
        <span className={avatarStyles.nobody} data-nobody="" aria-hidden="true" />
      )
    ) : (
      <span className={styles.propertyText}>
        {property === "project" && <ProjectMarker projectId={request.projectId} />}
        {property === "status" && <status.icon data-icon-size="xs" aria-hidden="true" />}
        <span className={styles.propertyValue}>{item.value}</span>
      </span>
    );
  const trigger = (
    <PopoverTrigger asChild>
      <button
        type="button"
        tabIndex={tabIndex}
        data-property={property}
        className={[styles.propertyTrigger, property === "pickedUpBy" && avatarStyles.trigger]
          .filter(Boolean)
          .join(" ")}
        aria-label={`${item.label}: ${item.value}`}
      >
        {shown}
      </button>
    </PopoverTrigger>
  );
  return (
    <Popover>
      {property === "requestType" ? (
        <Tooltip morph="plain" content={item.value}>
          {trigger}
        </Tooltip>
      ) : (
        trigger
      )}
      <PopoverContent aria-label={item.label}>
        <div className={styles.propertyDetail}>
          <p className={styles.propertyLabel}>{item.label}</p>
          {property === "createdAt" ? <LocalTime iso={request.createdAt} time /> : <p>{item.value}</p>}
          {property === "project" && <ProjectRequestsLink projectId={request.projectId} />}
        </div>
      </PopoverContent>
    </Popover>
  );
}
