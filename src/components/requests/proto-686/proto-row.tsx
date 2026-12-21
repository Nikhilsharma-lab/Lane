"use client";
// PROTOTYPE (#686), throwaway: the Triage row in three directions beside today's. A fork of request-row.tsx that keeps
// its grid row, menu, preview, selection and follow-up folds, and changes only what the row shows and in what order.
// Lives on prototype/686-requests-list only. Never merge. NOT THE FINAL UI: nothing here is copied into the spec's build.
import { memo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleDashed,
  CornerDownRight,
  CornerLeftUp,
  MessageSquareWarning,
  PanelRight,
  SquareCheck,
} from "lucide-react";
import { formatRequestCode } from "@/lib/request-code";
import { concernMarker } from "@/lib/request-reviewer-rules";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { ContextMenu, type ContextMenuItem } from "@/components/arc/context-menu/context-menu";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { ProjectMarker } from "@/components/projects/project-marker";
import { projectToneForId } from "@/lib/project-tone";
import { rowBlockedTag, rowDue, rowJourney } from "@/lib/request-overview";
import { REQUEST_PRIORITY_LABELS } from "@/lib/request-constants";
import { requestDetailHref } from "@/lib/request-workspace";
import { ROW_MENU_HINTS } from "@/lib/keyboard-shortcuts";
import { RequestRow } from "../request-row";
import { LocalTime } from "../local-time";
import { GlyphMenu } from "../glyph-menu";
import { followUpCount, requestRowLabel } from "../request-row-label";
import { withGoToOriginal } from "../request-row-menu";
import { PriorityGlyph, StatusGlyph, useRequestRowPresentation } from "../row-presentation";
import { statusOfJourney } from "../tasks/statuses";
import { useDueNow } from "../due-tag";
import { REQUEST_PREVIEW_ID, useRequestPeekOpener } from "../request-peek";
import { useRowLoadAhead } from "../request-peek-load-ahead";
import { LabelDot, useRequestLabels } from "../request-labels";
import styles from "../request-rows.module.css";
import avatarStyles from "../request-picker-avatar.module.css";
import own from "./proto-row.module.css";
import { useProto686 } from "./variant";

type RowProps = ComponentProps<typeof RequestRow>;

/** Today's row for Baseline and for every one-line row; a direction's row beside the preview. */
export function ProtoRow(props: RowProps) {
  const variant = useProto686();
  if (variant === 1 || props.layout !== "triage") return <RequestRow {...props} />;
  return <VariantRow {...props} variant={variant} />;
}

const VariantRow = memo(function VariantRow({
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
  onShowOriginal,
  onFoldFollowUps,
  onCheckedChange,
  variant,
}: RowProps & { variant: number }) {
  const labels = useRequestLabels(request);
  const presentation = useRequestRowPresentation();
  const identity = presentation?.identities[request.id];
  const codeOf = (row: typeof request) =>
    (row.requestNumber === undefined ? null : formatRequestCode(row.requestNumber)) ??
    presentation?.identities[row.id]?.code ??
    "";
  const code = codeOf(request);
  const originalCode = original ? codeOf(original) : "";
  const rowRef = useRef<HTMLDivElement>(null);
  const rest = useRowLoadAhead(requestDetailHref(request.id, "all"), request.id);
  const actionItems = presentation?.menuItems(request, rowKey) ?? [];
  const showOriginal = original && originalCode ? () => onShowOriginal?.(original.id) : null;
  const peek = useRequestPeekOpener();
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
          ? [{ id: "peek", label: "Preview", icon: <PanelRight />, onSelect: () => peek(request.id, rowKey) }]
          : []),
      ]
    : [];
  const journey = rowJourney(request);
  const status = statusOfJourney(journey);
  const now = useDueNow();
  const due = rowDue(request, now);
  const blocked = rowBlockedTag(request);
  const concerns = concernMarker(request);
  const priorityLabel = identity ? REQUEST_PRIORITY_LABELS[identity.priority] : "";
  const requester = (request.requesterName ?? request.creatorName)?.trim() || "Unknown member";
  const [menuOpen, setMenuOpen] = useState(false);
  // L3: in these directions every Display switch does its job on the Triage row too.
  const shows = (key: string) => visibility[key] !== false;

  const statusControl = identity && shows("status") && (
    <GlyphMenu
      label="Request status"
      items={actionItems.find((item) => item.id === "status")?.children ?? []}
      tip={`Status: ${status.label}`}
    >
      <button
        type="button"
        tabIndex={-1}
        className={`${styles.identityControl} ${own.glyph}`}
        data-status={journey.status}
        aria-haspopup="menu"
        aria-label={`Status: ${status.label}`}
      >
        <StatusGlyph status={journey.status} />
      </button>
    </GlyphMenu>
  );
  // D4: one colour for the bars (Urgent keeps its filled square); the number of bars says the priority.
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
          className={`${styles.identityControl} ${own.glyph} ${own.priority}`}
          data-priority={identity.priority}
          aria-haspopup="menu"
          aria-label={`Priority: ${priorityLabel}`}
        >
          <PriorityGlyph priority={identity.priority} />
        </button>
      </GlyphMenu>
    ) : (
      <Tooltip morph="plain" content={`Priority: ${priorityLabel}`}>
        <span
          className={`${styles.identityControl} ${own.glyph} ${own.priority}`}
          data-priority={identity.priority}
          data-readonly=""
        >
          <PriorityGlyph priority={identity.priority} />
        </span>
      </Tooltip>
    ));

  // D3: the signals as quiet words with an icon, never bordered pills. Their words never shrink (L1, L2).
  const followUpOf = showOriginal && (
    <button
      type="button"
      tabIndex={-1}
      className={own.signalButton}
      data-row-property="follow-up-of"
      aria-label={`Follow-up of ${originalCode}: show it`}
      onClick={showOriginal}
    >
      <CornerLeftUp data-icon-size="xs" aria-hidden="true" />
      {originalCode}
    </button>
  );
  const followUpsFold = followUps > 0 && (
    <button
      type="button"
      tabIndex={-1}
      className={own.signalButton}
      data-row-property="follow-ups"
      aria-expanded={!folded}
      aria-label={`${folded ? "Show" : "Hide"} ${followUpCount(followUps)}`}
      onClick={() => onFoldFollowUps?.(request.id, !folded)}
    >
      {folded ? <ChevronRight data-icon-size="xs" /> : <ChevronDown data-icon-size="xs" />}
      {variant === 4 ? followUps : followUpCount(followUps)}
    </button>
  );
  const blockedText = blocked && (
    <span className={own.signal} data-tone="warning" data-row-property={blocked.property} aria-hidden="true">
      <CircleAlert data-icon-size="xs" />
      {blocked.label}
    </span>
  );
  const concernsText = concerns && (
    <span className={own.signal} data-tone="warning" data-row-property="concerns" aria-hidden="true">
      <MessageSquareWarning data-icon-size="xs" />
      {concerns}
    </span>
  );
  const dueText = due.kind !== "none" && (
    <span className={own.signal} data-tone="warning" data-row-property="due" data-due={due.kind} aria-hidden="true">
      <CalendarClock data-icon-size="xs" />
      {due.label}
    </span>
  );
  const project = shows("project") && request.projectId && (
    <span className={own.text} data-row-property="project">
      <ProjectMarker projectId={request.projectId} />
      <span className={own.clip}>{request.projectName ?? "Unavailable Project"}</span>
    </span>
  );
  const labelList = shows("requestType") && labels.length > 0 && (
    <span className={own.dots} data-row-property="requestType" title={labels.map((label) => label.name).join(", ")}>
      {labels.map((label) => (
        <LabelDot key={label.id} colour={label.colour} />
      ))}
    </span>
  );
  const codeText = code && (
    <span className={own.code} data-request-code>
      {code}
    </span>
  );
  const age = shows("createdAt") && <LocalTime className={own.age} iso={request.createdAt} year={false} />;
  const assigneeColumn = columns.find((column) => column.key === "pickedUpBy");
  // D5: nobody is a quiet dashed ring (Ledger leaves the slot empty); someone is their coloured avatar.
  const assignee =
    shows("pickedUpBy") &&
    (request.assignedTo ? (
      <span className={own.assignee} data-row-property="pickedUpBy">
        {assigneeColumn?.render(request)}
      </span>
    ) : variant === 4 ? (
      <span className={own.assignee} data-row-property="pickedUpBy" data-empty="" aria-hidden="true" />
    ) : (
      <span className={own.assignee} data-row-property="pickedUpBy" title="Unassigned" aria-hidden="true">
        <CircleDashed className={own.nobody} />
      </span>
    ));
  const title = columns[0].render(request, isHomeCopy ? undefined : rowKey);
  const nestedMark = depth > 0 && <CornerDownRight className={own.nested} data-icon-size="xs" aria-hidden="true" />;

  let content: ReactNode;
  if (variant === 2) {
    // Title first: the title leads, two lines at most; one quiet line of glyphs and words; one avatar, the assignee's.
    content = (
      <div role="gridcell" className={own.content}>
        <span className={own.titleLine}>
          {nestedMark}
          {title}
          {age}
        </span>
        <span className={own.meta} data-row-meta="">
          {statusControl}
          {priorityControl}
          {codeText}
          <span className={own.mid}>
            {shows("submittedBy") && (
              <span className={own.text}>
                <span className={own.clip}>{requester}</span>
              </span>
            )}
            {project}
            {labelList}
            {followUpOf}
            {followUpsFold}
            {blockedText}
            {concernsText}
            {dueText}
          </span>
          {assignee}
        </span>
      </div>
    );
  } else if (variant === 3) {
    // Inbox, after Arc's Inbox triage: the person, their Project and the age; the title raised; the problem as
    // Arc's preview line; glyphs, the code and the one most pressing signal; the assignee at the end.
    const signal = dueText || blockedText || concernsText || followUpOf;
    const preview = request.reframedProblem?.trim();
    content = (
      <div role="gridcell" className={own.content}>
        <span className={own.face} aria-hidden="true">
          <span className={avatarStyles.trigger}>
            <Avatar
              name={requester}
              size="sm"
              className={avatarStyles.avatar}
              data-avatar-tone={projectToneForId(requester)}
            />
          </span>
        </span>
        <span className={own.main}>
          <span className={own.top}>
            {nestedMark}
            <span className={own.name}>{requester}</span>
            {shows("project") && request.projectId && (
              <span className={own.company}>{request.projectName ?? "Unavailable Project"}</span>
            )}
            {age}
          </span>
          <span className={own.subject} data-wrap={preview ? undefined : ""}>
            {title}
          </span>
          {preview && <span className={own.preview}>{preview}</span>}
          <span className={own.meta} data-row-meta="">
            {statusControl}
            {priorityControl}
            {codeText}
            <span className={own.mid}>
              {signal}
              {followUpsFold}
              {labelList}
            </span>
            {assignee}
          </span>
        </span>
      </div>
    );
  } else {
    // Ledger: glyphs and the code lead in fixed columns, so every title starts at the same edge and every fact sits
    // in the same slot down the list; words below the title; nobody leaves the assignee slot empty.
    content = (
      <div role="gridcell" className={own.content}>
        <span className={own.lead}>
          {priorityControl}
          {statusControl}
        </span>
        <span className={own.main}>
          <span className={own.titleLine}>
            {nestedMark}
            {title}
            {age}
          </span>
          <span className={own.meta} data-row-meta="">
            <span className={own.codeSlot}>{codeText}</span>
            <span className={own.mid}>
              {project}
              {shows("submittedBy") && (
                <span className={own.text}>
                  <span className={own.clip}>{requester}</span>
                </span>
              )}
              {labelList}
              <span className={own.signals}>
                {followUpOf}
                {followUpsFold}
                {blockedText}
                {concernsText}
                {dueText}
              </span>
            </span>
            {assignee}
          </span>
        </span>
      </div>
    );
  }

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
      className={`${styles.row} ${own.row}`}
      data-v={variant}
      data-pressable=""
      data-proto-row=""
      data-selected={checked || undefined}
      data-previewed={previewed || undefined}
      data-menu-open={menuOpen || undefined}
      data-sending={request.sending || undefined}
      {...rest.focus}
      {...rest.pointer}
    >
      <div role="gridcell" className={`${styles.selectCell} ${own.selectCell}`}>
        <Checkbox
          tabIndex={-1}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          aria-label={`Select ${request.title}`}
        />
      </div>
      {content}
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
});
