"use client";

import type { ListGroup, ListModel } from "../list-view-model";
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
  isGuest,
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
  groupId,
  presentation,
  footer,
}: {
  model: ListModel;
  workspaceEmpty: boolean;
  canCreate: boolean;
  projectName?: string;
  projectFilter: RequestProjectFilter;
  isGuest: boolean;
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
  groupId: string;
  presentation: ReturnType<typeof useRequestRowPresentation>;
  footer?: ReactNode;
}) {
  const emptyLine = listEmptyLine(model.filters, { workspaceEmpty, readOnly: !canCreate });
  const gridLabel = projectName
    ? `${projectName} Requests`
    : projectFilter === "none"
      ? "Requests without a Project"
      : isGuest
        ? "My Requests"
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
  const renderRow = (request: OverviewRequest, level?: number) => (
    <RequestRow
      key={request.id}
      request={request}
      columns={columns}
      visibility={columnVisibility}
      level={level}
      tabbable={grid.tabbable === `r:${request.id}`}
      previewed={shownPeek === request.id}
      checked={selection.selected.some((row) => row.id === request.id)}
      disabled={selection.busy}
      onCheckedChange={(checked) => selection.toggle(request.id, checked)}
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
          role={grouped ? "treegrid" : "grid"}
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
                  {group.shown.map((request) => renderRow(request))}
                  {renderMore(group)}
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
                            <span className={styles.groupCount}>{count}</span>
                          </button>
                        </h2>
                      </div>
                      {/* #285 (C24): while the Open header holds the grid's one tab stop, Tab goes on from it to its New Request. */}
                      {presentation && canCreate && group.key === "status:open" && (
                        <div role="gridcell" className={styles.groupAddCell}>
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
                        </div>
                      )}
                    </div>
                    <div id={id} hidden={collapsed}>
                      {group.shown.map((request) => renderRow(request, 2))}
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
