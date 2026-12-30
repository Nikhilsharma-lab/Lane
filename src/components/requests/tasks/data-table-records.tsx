"use client";

import type { ListGroup, ListModel, ListRow } from "../list-view-model";
import { Fragment, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { KeyCap } from "@/components/keyboard/key-caps";
import { listEmptyLine } from "../list-empty-state";
import { ListEmptyState } from "../list-empty-state-view";
import type { OverviewRequest } from "@/lib/request-overview";
import type { FinishedView, RequestProjectFilter, RequestStatusFilter } from "@/lib/request-workspace";
import { NewRequestLink } from "../new-request-link";
import type { useRequestRowPresentation } from "../row-presentation";
import { RequestRow } from "../request-row";
import type { useRequestSelection } from "../use-request-selection";
import { requestCount } from "../request-row-label";
import type { useRequestGrid } from "../use-request-grid";
import { preloadRequestPeek } from "../request-peek";
import type { RequestColumn } from "./columns";
import type { OlderReads } from "./data-table";
import styles from "../request-rows.module.css";
import layoutStyles from "./data-table-toolbar.module.css";
import buttonStyles from "@/components/arc/button/button.module.css";

export function DataTableRecords({
  model,
  workspaceEmpty,
  canCreate,
  projectName,
  projectFilter,
  older,
  groups,
  grouped,
  collapsedGroups,
  grid,
  pendingRead,
  showGroupMore,
  columns,
  columnVisibility,
  shownPeek,
  selection,
  welcome,
  matching,
  filter,
  clearFilters,
  gridRef,
  captureOpen,
  peekAvailable,
  rowLayout = "line",
  groupId,
  onShowOriginal,
  onFoldFollowUps,
  presentation,
  footer,
}: {
  model: ListModel;
  workspaceEmpty: boolean;
  canCreate: boolean;
  projectName?: string;
  projectFilter: RequestProjectFilter;
  older?: OlderReads;
  groups: ListGroup[];
  grouped: boolean;
  collapsedGroups: string[];
  grid: ReturnType<typeof useRequestGrid>;
  pendingRead: FinishedView | null;
  showGroupMore: (group: ListGroup) => void;
  columns: RequestColumn[];
  columnVisibility: Record<string, boolean>;
  shownPeek: string | null;
  selection: ReturnType<typeof useRequestSelection>;
  welcome?: ReactNode;
  matching: OverviewRequest[];
  filter: RequestStatusFilter;
  clearFilters: () => void;
  gridRef: RefObject<HTMLDivElement | null>;
  captureOpen: (event: ReactMouseEvent<HTMLDivElement>) => void;
  peekAvailable: boolean;
  /** #636: Inbox triage’s rows, or today’s one-line rows (the preview folded on a wide list). */
  rowLayout?: "triage" | "line";
  groupId: string;
  /** #564: "Follow-up of LAN-n" jumps to the Original Request's row. */
  onShowOriginal: (id: string) => void;
  /** #564: "N follow-ups" folds an Original Request's follow-ups away, or shows them. */
  onFoldFollowUps: (id: string, fold: boolean) => void;
  presentation: ReturnType<typeof useRequestRowPresentation>;
  footer?: ReactNode;
}) {
  const emptyLine = listEmptyLine(model.filters, { workspaceEmpty, readOnly: !canCreate });
  const gridLabel = projectName
    ? `${projectName} Requests`
    : projectFilter === "none"
      ? "Requests without a Project"
      : "Requests";
  const olderError = older?.error ?? null;
  // A failed read says so under its group's Show more, or below the list when no shown group continues that read.
  const errorInGroup =
    olderError !== null &&
    groups.some((group) => group.older === olderError.read && (!grouped || !collapsedGroups.includes(group.key)));
  const renderMore = (group: ListGroup, level?: number) => {
    if (!group.more) return null;
    const key = `m:${group.key}`;
    const error = olderError && group.older === olderError.read ? olderError.message : null;
    return (
      <div
        role="row"
        aria-level={level}
        aria-label={grouped ? `Show more ${group.label} Requests` : "Show more Requests"}
        tabIndex={grid.tabbable === key ? 0 : -1}
        data-grid-row={key}
        className={layoutStyles.showMoreRow}
      >
        <div role="gridcell" className={layoutStyles.showMoreCell}>
          <Button
            variant="ghost"
            size="sm"
            tabIndex={-1}
            loading={group.older !== null && pendingRead === group.older}
            onClick={() => showGroupMore(group)}
          >
            Show more
          </Button>
          {error && (
            <p role="alert" className={layoutStyles.showMoreError}>
              {error}
            </p>
          )}
        </div>
      </div>
    );
  };
  // #564: an ungrouped list that shows nesting is a tree too: its top-level rows are level 1.
  const tree = grouped || model.nests;
  // Each copy of a Request is its own row; checking, previewing and acting on it go by the Request.
  const renderRow = (entry: ListRow, level?: number) => (
    <RequestRow
      key={entry.key}
      rowKey={entry.key}
      isHomeCopy={entry.isHomeCopy}
      depth={entry.depth}
      original={entry.original}
      followUps={entry.followUps}
      folded={entry.folded}
      layout={rowLayout}
      onShowOriginal={onShowOriginal}
      onFoldFollowUps={onFoldFollowUps}
      request={entry.request}
      columns={columns}
      visibility={columnVisibility}
      level={level === undefined ? undefined : level + entry.depth}
      tabbable={grid.tabbable === entry.key}
      previewed={shownPeek === entry.request.id}
      checked={selection.selected.some((row) => row.id === entry.request.id)}
      disabled={selection.busy}
      onCheckedChange={(checked) => selection.toggle(entry.request.id, checked)}
    />
  );
  return (
    <div className={`${styles.records} ${layoutStyles.recordRegion}`}>
      {emptyLine.kind === "welcome" ? (
        welcome
      ) : !matching.length ? (
        <ListEmptyState line={emptyLine} status={filter} onClear={clearFilters} />
      ) : (
        <div
          ref={gridRef}
          role={tree ? "treegrid" : "grid"}
          aria-label={gridLabel}
          aria-multiselectable="true"
          className={styles.list}
          data-request-grid=""
          {...grid.gridProps}
          onClickCapture={captureOpen}
          // A keyboard user on a row may press Space next: fetch the preview's code ahead of it.
          onFocus={(event) => {
            grid.gridProps.onFocus(event);
            if (peekAvailable) preloadRequestPeek();
          }}
        >
          {!grouped
            ? groups.map((group) => (
                <Fragment key={group.key}>
                  {group.entries.map((entry) => renderRow(entry, tree ? 1 : undefined))}
                  {renderMore(group, tree ? 1 : undefined)}
                </Fragment>
              ))
            : groups.map((group) => {
                const collapsed = collapsedGroups.includes(group.key);
                const id = `${groupId}-${group.key}`;
                // A212: the group's full count, never "N of M"; its Show more says there is more.
                const count = requestCount(group.count);
                const headerKey = `g:${group.key}`;
                return (
                  <div key={group.key} role="rowgroup" className={styles.group} aria-label={`${group.label} Requests`}>
                    <div
                      role="row"
                      aria-level={1}
                      aria-expanded={!collapsed}
                      aria-label={`${group.label}, ${count}`}
                      tabIndex={grid.tabbable === headerKey ? 0 : -1}
                      data-grid-row={headerKey}
                      className={presentation ? `${styles.groupRow} ${styles.groupHeader}` : styles.groupRow}
                    >
                      <div role="gridcell" className={styles.groupCell}>
                        <h2 className={styles.groupHeading}>
                          <button
                            type="button"
                            tabIndex={-1}
                            className={styles.groupButton}
                            aria-expanded={!collapsed}
                            aria-controls={id}
                            aria-label={`${collapsed ? "Expand" : "Collapse"} ${group.label} group`}
                            onClick={() => grid.toggleGroup(group.key, !collapsed)}
                          >
                            {collapsed ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                            <span>{group.label}</span>
                            {/* Spec #715 (#717): a bare number beside the name; the row's name says it in words. */}
                            <span className={styles.groupCount} aria-hidden="true">
                              {group.count}
                            </span>
                          </button>
                        </h2>
                      </div>
                      {/* #285 (C24): while the Open header holds the grid's one tab stop, Tab goes on from it to its New
                          Request. Spec #715 (#717): every header keeps the cell, empty without the button, so the
                          headers stand alike down the list. */}
                      {presentation && (
                        <div role="gridcell" className={styles.groupAddCell}>
                          {canCreate && group.key === "status:open" && (
                            <Tooltip
                              morph="plain"
                              content={
                                <>
                                  New Request<KeyCap className={styles.tipKey}>C</KeyCap>
                                </>
                              }
                            >
                              <NewRequestLink
                                tabIndex={grid.tabbable === headerKey ? 0 : -1}
                                className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.iconCircle}`}
                                aria-label="New Request"
                              >
                                <Plus aria-hidden="true" />
                              </NewRequestLink>
                            </Tooltip>
                          )}
                        </div>
                      )}
                    </div>
                    <div id={id} hidden={collapsed}>
                      {group.entries.map((entry) => renderRow(entry, 2))}
                      {renderMore(group, 2)}
                    </div>
                  </div>
                );
              })}
        </div>
      )}
      {olderError && !errorInGroup && !workspaceEmpty && (
        <p role="alert" className={layoutStyles.showMoreError}>
          {olderError.message}
        </p>
      )}
      {footer}
    </div>
  );
}
