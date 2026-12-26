"use client";

import { useRequestLabels } from "./request-labels";
import { requestLabelKeys } from "@/lib/request-labels";
import { memo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  CornerLeftUp,
  PanelRight,
  SquareCheck,
} from "lucide-react";
import { formatRequestCode } from "@/lib/request-code";
import { concernMarker } from "@/lib/request-reviewer-rules";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Badge } from "@/components/arc/badge/badge";
import { LocalTime } from "./local-time";
import { rowBlockedTag, rowDue, rowJourney, type OverviewRequest } from "@/lib/request-overview";
import { REQUEST_PRIORITY_LABELS } from "@/lib/request-constants";
import { requestDetailHref } from "@/lib/request-workspace";
import { ROW_MENU_HINTS } from "@/lib/keyboard-shortcuts";
import type { RequestColumn } from "./tasks/columns";
import { GlyphMenu } from "./glyph-menu";
import { followUpCount, requestRowLabel } from "./request-row-label";
import { withGoToOriginal } from "./request-row-menu";
import type { GridKey } from "./request-grid-keys";
import styles from "./request-rows.module.css";
import triageStyles from "./request-triage-row.module.css";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { ContextMenu, type ContextMenuItem } from "@/components/arc/context-menu/context-menu";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { PriorityGlyph, StatusGlyph, useRequestRowPresentation } from "./row-presentation";
import { statusOfJourney } from "./tasks/statuses";
import { DueTag, useDueNow } from "./due-tag";
import { REQUEST_PREVIEW_ID, useRequestPeekOpener } from "./request-peek";
import { useRowLoadAhead } from "./request-peek-load-ahead";

type RequestRowProps = {
  request: OverviewRequest;
  columns: RequestColumn[];
  visibility: Record<string, boolean>;
  checked: boolean;
  previewed?: boolean;
  disabled: boolean;
  /** Plan item 2.4: this row holds the grid's one tab stop. */
  tabbable?: boolean;
  /** The treegrid level (2 under a group header, its original's plus one when nested); left out of a flat grid. */
  level?: number;
  /** #564: this copy's grid row key ("r:{id}", or "r:{top}/…/{id}" nested under its Original Request). */
  rowKey?: GridKey;
  /** #564: the copy in the Request's own group (the one a return to the Request lands on). */
  isHomeCopy?: boolean;
  /** #564: how many steps in it shows, under its Original Request; 0 at the top of its group. */
  depth?: number;
  /** #564: the Original Request shown elsewhere in the list, for the "Follow-up of LAN-n" pill. */
  original?: OverviewRequest | null;
  /** #564: the follow-ups shown directly under it (its "N follow-ups" pill), and whether they are folded away. */
  followUps?: number;
  folded?: boolean;
  /** #636: Inbox triage's row (beside the preview, or on a narrow list), or today's one-line row with its property
   * columns (the preview folded on a wide list). Fixtures without the list's panes draw the one-line row. */
  layout?: "triage" | "line";
  /** Excluded from the memo comparison, as onCheckedChange is: callers pass stable functions. */
  onShowOriginal?: (id: string) => void;
  onFoldFollowUps?: (id: string, fold: boolean) => void;
  /** Excluded from the memo comparison: callers pass a fresh closure each render,
   * so the handler must act on the latest selection itself (useRequestSelection does). */
  onCheckedChange: (checked: boolean) => void;
};

const shallowEqual = (a: object, b: object) => {
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => Object.is(left[key], right[key]));
};

/** Each RSC response and each overlay patch hands rows new objects. A row
 * re-renders only when what it shows changed: its id, status, priority,
 * request number or another saved field (compared field by field), its
 * selection, or the view's columns (plan item 1.14). A status view or Project
 * change re-renders only the rows it brings in (#296). The row presentation
 * context still re-renders rows when codes or priorities change. */
function sameRow(previous: RequestRowProps, next: RequestRowProps) {
  return (
    previous.previewed === next.previewed &&
    previous.layout === next.layout &&
    previous.checked === next.checked &&
    previous.disabled === next.disabled &&
    previous.tabbable === next.tabbable &&
    previous.level === next.level &&
    previous.rowKey === next.rowKey &&
    previous.isHomeCopy === next.isHomeCopy &&
    previous.depth === next.depth &&
    previous.followUps === next.followUps &&
    previous.folded === next.folded &&
    previous.original?.id === next.original?.id &&
    previous.original?.requestNumber === next.original?.requestNumber &&
    previous.columns === next.columns &&
    shallowEqual(previous.visibility, next.visibility) &&
    (previous.request === next.request || shallowEqual(previous.request, next.request))
  );
}

export const RequestRow = memo(function RequestRow({
  request,
  columns,
  visibility,
  checked,
  previewed = false,
  disabled,
  tabbable = false,
  level,
  rowKey = `r:${request.id}`,
  isHomeCopy = true,
  depth = 0,
  original = null,
  followUps = 0,
  folded = false,
  layout = "line",
  onShowOriginal,
  onFoldFollowUps,
  onCheckedChange,
}: RequestRowProps) {
  const labels = useRequestLabels(request);
  const presentation = useRequestRowPresentation();
  const identity = presentation?.identities[request.id];
  const codeOf = (row: OverviewRequest) =>
    (row.requestNumber === undefined ? null : formatRequestCode(row.requestNumber)) ??
    presentation?.identities[row.id]?.code ??
    "";
  const code = codeOf(request);
  // #564: the pill names its original by code; an original without one yet (still sending) has no pill.
  const originalCode = original ? codeOf(original) : "";
  const rowRef = useRef<HTMLDivElement>(null);
  // Plan item 2.4: keyboard focus rests on the row, so the row prefetches its detail once the person stops on it.
  // #258: that rest, by keyboard or pointer, also reads the Request into its preview, where the list offers one.
  const rest = useRowLoadAhead(requestDetailHref(request.id, "all"), request.id);
  const actionItems = presentation?.menuItems(request, rowKey) ?? [];
  const showOriginal = original && originalCode ? () => onShowOriginal?.(original.id) : null;
  // Plan item 2.12: Preview, where the list offers it (1280px and wider with a mouse).
  const peek = useRequestPeekOpener();
  // The row menu names the keys it can stand in for; nothing else carries a hint. A28: each item has its own icon.
  const menuItems: ContextMenuItem[] = presentation
    ? [
        ...withGoToOriginal(actionItems, showOriginal && { code: originalCode, show: showOriginal }),
        {
          id: "select",
          label: checked ? "Deselect" : "Select",
          icon: <SquareCheck />,
          shortcut: ROW_MENU_HINTS.select,
          separatorBefore: true,
          disabled,
          onSelect: () => onCheckedChange(!checked),
        },
        {
          id: "open",
          label: "Open Request",
          icon: <ArrowUpRight />,
          shortcut: ROW_MENU_HINTS.open,
          onSelect: () => rowRef.current?.querySelector<HTMLAnchorElement>("a[data-request-title]")?.click(),
        },
        ...(peek
          ? [
              {
                id: "peek",
                label: "Preview",
                icon: <PanelRight />,

                onSelect: () => peek(request.id, rowKey),
              },
            ]
          : []),
      ]
    : [];
  // #133: the one journey status and, while Measuring, the due tag (the row's name reads both).
  const journey = rowJourney(request);
  const status = statusOfJourney(journey);
  const now = useDueNow();
  const due = rowDue(request, now);
  const blocked = rowBlockedTag(request);
  // #77: open concerns from saved reviews, on Open rows only. The row's name already reads it, so the marker is not read twice.
  const concerns = concernMarker(request);
  const priorityLabel = identity ? REQUEST_PRIORITY_LABELS[identity.priority] : "";
  // #636: the Triage row names the Requester, as the side panel's card does.
  const triage = layout === "triage";
  const requester = (request.requesterName ?? request.creatorName)?.trim() || "Unknown member";
  // An open row menu keeps the row lit while the pointer is on the menu.
  const [menuOpen, setMenuOpen] = useState(false);
  // Compact rows carry only saved facts; an unset type or Project is not one.
  const unset = (key: string) =>
    key === "requestType" ? !requestLabelKeys(request).length : key === "project" ? !request.projectId : false;
  const statusControl = identity && visibility.status !== false && (
    <GlyphMenu
      label="Request status"
      items={actionItems.find((item) => item.id === "status")?.children ?? []}
      tip={`Status: ${status.label}`}
    >
      <button
        type="button"
        tabIndex={-1}
        className={styles.identityControl}
        data-status={journey.status}
        aria-haspopup="menu"
        aria-label={`Status: ${status.label}`}
      >
        <StatusGlyph status={journey.status} />
      </button>
    </GlyphMenu>
  );
  // #240 decision 6 (A213): every status shows its priority; it changes only while Open, as on Request detail.
  const priorityControl =
    identity &&
    (request.canEdit ? (
      <GlyphMenu
        label="Request priority"
        items={actionItems.find((item) => item.id === "priority")?.children ?? []}
        tip={`Priority: ${priorityLabel}`}
      >
        <button
          type="button"
          tabIndex={-1}
          className={styles.identityControl}
          data-priority={identity.priority}
          aria-haspopup="menu"
          aria-label={`Priority: ${priorityLabel}`}
        >
          <PriorityGlyph priority={identity.priority} />
        </button>
      </GlyphMenu>
    ) : (
      <Tooltip morph="plain" content={`Priority: ${priorityLabel}`}>
        <span className={styles.identityControl} data-priority={identity.priority} data-readonly="">
          <PriorityGlyph priority={identity.priority} />
        </span>
      </Tooltip>
    ));
  // The signals a row carries whatever its layout: the follow-up pills, the blocked badge and concerns, then the due tag.
  // #636: in a Triage row on a very narrow list the pills keep only their code and count (their full words are in the
  // row's name and their own labels).
  const pills = (
    <>
      {/* #564: the original this follow-up follows, shown elsewhere in the list; a click jumps there, without opening it. */}
      {showOriginal && (
        <button
          type="button"
          tabIndex={-1}
          className={styles.propertyTrigger}
          data-row-property="follow-up-of"
          aria-label={`Follow-up of ${originalCode}: show it`}
          onClick={showOriginal}
        >
          <Badge size="sm" tone="neutral" icon={<CornerLeftUp data-icon-size="xs" />}>
            <span className={triageStyles.secondaryLabel}>Follow-up of </span>
            {originalCode}
          </Badge>
        </button>
      )}
      {/* #564: the follow-ups shown under it fold away and back; → and ← do the same from the keyboard. */}
      {followUps > 0 && (
        <button
          type="button"
          tabIndex={-1}
          className={styles.propertyTrigger}
          data-row-property="follow-ups"
          aria-expanded={!folded}
          aria-label={`${folded ? "Show" : "Hide"} ${followUpCount(followUps)}`}
          onClick={() => onFoldFollowUps?.(request.id, !folded)}
        >
          <Badge size="sm" tone="neutral">
            <span className={styles.followUpsPill}>
              {followUps}
              <span className={triageStyles.secondaryLabel}>{followUps === 1 ? " follow-up" : " follow-ups"}</span>
              {folded ? <ChevronRight data-icon-size="xs" /> : <ChevronDown data-icon-size="xs" />}
            </span>
          </Badge>
        </button>
      )}
      {/* #534: an Open, measured Request without a PRD. */}
      {blocked && (
        <span data-row-property={blocked.property} aria-hidden="true" title={blocked.label}>
          <Badge size="sm" tone="warning" className={styles.blockedBadge}>
            <span className={styles.blockedWords}>{blocked.label}</span>
          </Badge>
        </span>
      )}
      {concerns && (
        <span data-row-property="concerns" aria-hidden="true">
          <Badge size="sm" tone="warning">
            {concerns}
          </Badge>
        </span>
      )}
    </>
  );
  const dueTag = due.kind !== "none" && (
    <span data-row-property="due" aria-hidden="true">
      <DueTag signal={due} />
    </span>
  );
  const nestedMark = depth > 0 && (
    <CornerDownRight className={styles.nestedMark} data-icon-size="xs" aria-hidden="true" />
  );
  const shownColumn = (key: string) => visibility[key] !== false && !unset(key);
  const property = (key: string) => {
    const column = columns.find((item) => item.key === key);
    return column && shownColumn(key) ? (
      <span data-row-property={key} className={triageStyles.property}>
        {column.render(request)}
      </span>
    ) : null;
  };
  // Plan item 2.4 (decision 8.24): an APG grid row. The row is the one tab
  // stop and carries every value in its name; each control inside it is
  // tabIndex -1 and stays reachable through the row menu or a key. The previewed row names the preview it controls.
  const row = (
    <div
      ref={rowRef}
      role="row"
      aria-level={level}
      aria-expanded={followUps ? !folded : undefined}
      aria-selected={checked}
      aria-current={previewed || undefined}
      aria-controls={previewed ? REQUEST_PREVIEW_ID : undefined}
      aria-label={requestRowLabel(
        request,
        identity,
        labels.map((label) => label.name),
        now,
        { followUpOf: originalCode || undefined, followUps },
      )}
      tabIndex={tabbable ? 0 : -1}
      id={isHomeCopy ? `request-row-${request.id}` : `request-row-${rowKey}`}
      data-grid-row={rowKey}
      data-request-id={request.id}
      data-request-home={isHomeCopy ? "" : undefined}
      data-depth={depth || undefined}
      style={depth ? ({ "--row-depth": depth } as CSSProperties) : undefined}
      className={triage ? `${styles.row} ${triageStyles.row}` : styles.row}
      data-pressable=""
      data-compact-row={presentation && !triage ? "true" : undefined}
      data-triage-row={triage ? "" : undefined}
      data-selected={checked || undefined}
      data-previewed={previewed || undefined}
      data-menu-open={menuOpen || undefined}
      data-sending={request.sending || undefined}
      {...rest.focus}
      {...rest.pointer}
    >
      <div role="gridcell" className={triage ? `${styles.selectCell} ${triageStyles.selectCell}` : styles.selectCell}>
        <Checkbox
          tabIndex={-1}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          aria-label={`Select ${request.title}`}
        />
      </div>
      {triage ? (
        // #636, after Arc Pro Inbox triage's row: the Requester's avatar; their name, the code and the age; the title;
        // then a quiet line with status, priority, the due tag, Project, the pills, the blocked badge and, at its end, the
        // assignee.
        <div role="gridcell" className={triageStyles.content}>
          <span className={triageStyles.face} aria-hidden="true">
            <Avatar name={requester} size="sm" />
          </span>
          <span className={triageStyles.main}>
            {/* #702 (L8): the ↳ mark stands before all three lines, so they share one left edge. */}
            {nestedMark}
            <span className={triageStyles.top}>
              <span className={triageStyles.name}>{requester}</span>
              {code && (
                <span className={triageStyles.code} data-request-code>
                  {code}
                </span>
              )}
              <LocalTime className={triageStyles.age} iso={request.createdAt} year={false} />
            </span>
            {columns[0].render(request, isHomeCopy ? undefined : rowKey)}
            <span data-row-meta="" className={triageStyles.meta}>
              <span className={triageStyles.pills}>
                {statusControl}
                {priorityControl}
                {/* #133, #696: the due tag leads the pills, so it is the last to lose its place on the line. Only the
                    follow-ups fold control is drawn before it (request-triage-row.module.css). */}
                {dueTag}
                {property("project")}
                {pills}
              </span>
              {visibility.pickedUpBy !== false && (
                <span data-row-property="pickedUpBy" className={triageStyles.assignee}>
                  {columns.find((column) => column.key === "pickedUpBy")?.render(request)}
                </span>
              )}
            </span>
          </span>
        </div>
      ) : (
        <div role="gridcell" className={styles.rowContent}>
          {nestedMark}
          {code && (
            <span className={styles.requestCode} data-request-code>
              {code}
            </span>
          )}
          {statusControl}
          {columns[0].render(request, isHomeCopy ? undefined : rowKey)}
          {priorityControl}
          <div className={styles.properties}>
            {pills}
            {dueTag}
            {columns
              .filter(
                (column) =>
                  column.key !== "title" &&
                  (!presentation || (column.key !== "status" && !unset(column.key))) &&
                  visibility[column.key] !== false,
              )
              .map((column) => (
                <span key={column.key} data-row-property={column.key}>
                  {column.render(request)}
                </span>
              ))}
          </div>
        </div>
      )}
    </div>
  );
  return presentation ? (
    <ContextMenu
      label={`Request ${code || "actions"}`}
      items={menuItems}
      asChild
      openOnClick={false}
      onOpenChange={setMenuOpen}
    >
      {row}
    </ContextMenu>
  ) : (
    row
  );
}, sameRow);
