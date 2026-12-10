"use client";

import { listViewModel, viewResets, withFollowUpsFolded } from "../list-view-model";
import {
  memo,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { AnimatePresence } from "motion/react";
import {
  listViewHref,
  usePublishHighlightedRequest,
  useRequestListUrlSync,
  useRequestListView,
  withEmptyWorkspaceStatus,
  withListContext,
} from "@/components/requests/list-view-state";
import { withListFilter, withoutAddedFilters } from "@/components/requests/list-filters";
import { usePendingMutations, usePendingRows } from "@/components/requests/pending-mutations-provider";
import { RequestWorkspaceKeyboard } from "../request-workspace-keyboard";
import type { FinishedCounts, OverviewRequest } from "@/lib/request-overview";
import {
  requestListHref,
  parseRequestStatusFilter,
  type FinishedView,
  type RequestStatusFilter,
} from "@/lib/request-workspace";
import { useRequestRowPresentation } from "../row-presentation";
import { RequestListSummary as ListSummary } from "../request-list-summary";
import { DataTableToolbar as Toolbar } from "./data-table-toolbar";
import { useRequestSelection } from "../use-request-selection";
import { RequestSelectionBar } from "../request-selection-bar";
import { useListAnnouncer } from "../list-announcer";
import { useRequestGrid } from "../use-request-grid";
import { gridKeysFor, groupOfKey, requestIdOf, type GridKey } from "../request-grid-keys";
import { RequestPeek, RequestPeekOpener, preloadRequestPeek, usePeekAvailable, type PeekViewer } from "../request-peek";
import { isSameTabRequestLink } from "../request-navigation";
import { RequestPeekLoadAhead, useListLoadAhead } from "../request-peek-load-ahead";
import { captureSequence } from "../request-sequence";
import { useListFeel } from "../list-feel";
import type { RequestColumn } from "./columns";
import { useDataTablePeek } from "./use-data-table-peek";
import { useDataTableView } from "./use-data-table-view";
import { DataTableRecords } from "./data-table-records";
import layoutStyles from "./data-table-toolbar.module.css";

// Plan item 2.4: the roving tab stop lives in DataTable, so a J, K or arrow
// re-renders it. These parts take stable props and skip that render; only the
// two rows whose tab stop moved re-render (RequestRow is memoised too).
const DataTableToolbar = memo(Toolbar);
const RequestListSummary = memo(ListSummary);

/**
 * A212: the older finished Requests behind each finished group's Show more (requests-overview.tsx): which reads
 * have more on the server, the one in flight, the last failure and its read, and how to start one.
 */
export type OlderReads = {
  more: Partial<Record<FinishedView, boolean>>;
  pending: FinishedView | null;
  error: { read: FinishedView; message: string } | null;
  load: (read: FinishedView) => void;
};

/**
 * Plan item 1.7: the status view and Project filter come from the layout's
 * list view state, not from server props, so switching either (and group,
 * sort and the in-list filter) re-renders here with no network request. The
 * "/" URL mirrors that state through useRequestListUrlSync.
 */
export function DataTable({
  columns,
  data: serverRows,
  projectName,
  context,
  isGuest = false,
  canCreate = false,
  footer,
  welcome,
  viewer,
  finishedCounts,
  older,
}: {
  columns: RequestColumn[];
  data: OverviewRequest[];
  projectName?: string;
  context?: { orgId: string };
  isGuest?: boolean;
  footer?: ReactNode;
  /** #285: the Open group's New Request, by the shared rule (`canCreateRequests`). */
  canCreate?: boolean;
  /** A212: every finished Request's count by status, for the group headers; without it, groups count what is loaded. */
  finishedCounts?: FinishedCounts;
  /** A212: the older-finished reads behind Show more; without them, Show more shows loaded rows only. */
  older?: OlderReads;
  /** Plan item 2.1: shown in the records region while the workspace has no Requests at all. */
  welcome?: ReactNode;
  /** Plan item 2.12: who is reading, for the Request preview. Without it (older fixtures) the list offers no preview. */
  viewer?: PeekViewer;
}) {
  const presentation = useRequestRowPresentation();
  const layoutRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryTrigger = useRef<HTMLButtonElement>(null);
  const groupId = useId();
  const [view, setView] = useRequestListView();
  const { ordering, grouping, collapsedGroups, status: filter, project: projectFilter } = view;
  // Plan item 1.5: pending lifecycle and priority moves apply before grouping
  // and sorting, so an optimistic change regroups the row in the next frame.
  const pendingMutations = usePendingMutations();
  const data = usePendingRows(serverRows);
  const hold = (pendingMutations?.unconfirmed ?? 0) > 0;
  useRequestListUrlSync(view, setView, hold);
  // Plan item 2.1: `data` already carries composer inserts, so the first Request
  // ends the empty state in the same frame. It is read before any filter, so a
  // status, Project or title filter never shows the welcome. Both states render
  // the same tree; only the records region's content swaps.
  const workspaceEmpty = welcome !== undefined && data.length === 0;
  // Nothing to filter yet, so a status from the URL goes before paint: the first
  // Request then lands in the "all" view. The URL sync above mirrors it with
  // replaceState (no navigation), and still holds while a mutation is pending.
  useLayoutEffect(() => {
    if (workspaceEmpty && filter !== "all") setView((view) => withEmptyWorkspaceStatus(view, true));
  }, [workspaceEmpty, filter, setView]);
  const viewColumnVisibility = view.columnVisibility;
  const columnVisibility = useMemo<Record<string, boolean>>(
    () => ({ project: projectFilter === "all", ...viewColumnVisibility }),
    [projectFilter, viewColumnVisibility],
  );
  // The composer's hidden-by-filters toast reads the same filters (plan item 2.3).
  const olderMore = older?.more;
  const server = useMemo(() => ({ finishedCounts, olderMore }), [finishedCounts, olderMore]);
  const model = useMemo(() => listViewModel(view, data, server), [view, data, server]);
  const { groups, matching, visibleRows } = model;
  const { title, requestType } = model.filters;
  const project = projectFilter === "all" ? "" : projectFilter;
  // A Viewer (#210) files nothing and moves nothing: no New Request in the Open group, no bulk move.
  const readOnly = viewer?.readOnly ?? false;
  const selectionScope = viewResets.selection(view, { orgId: context?.orgId, isGuest, readOnly });
  const selection = useRequestSelection(selectionScope, visibleRows, context, isGuest, readOnly);
  const announce = useListAnnouncer();
  // Plan item 2.12: the Request preview beside the list. Space or the row menu opens it; it follows
  // the list's active row (J and K). Below 1280px, phones and touch screens open the full page (#240 decision 2).
  const peekAvailable = usePeekAvailable() && Boolean(presentation && context && viewer);
  const [peekId, setPeekId] = useState<string | null>(null);
  const shownPeek = peekAvailable ? peekId : null;
  const peekIdRef = useRef(peekId);
  useLayoutEffect(() => {
    peekIdRef.current = peekId;
  });
  // #564: the copy the preview was opened from, or last followed to with J and K; closing returns focus there.
  const peekKeyRef = useRef<GridKey | null>(null);
  const openPeek = useCallback(
    (id: string, key: GridKey) => {
      // Said once on opening; following J and K reads the row's own name instead.
      if (!peekIdRef.current) announce("Preview open. Esc closes it.", { key: "preview" });
      // The preview belongs to the Request: moving between its copies keeps it, and the copy it was opened from.
      if (peekIdRef.current !== id) peekKeyRef.current = key;
      setPeekId(id);
      // One panel at the list's edge: the preview and the summary replace each other.
      setSummaryOpen(false);
      preloadRequestPeek();
    },
    [announce],
  );
  // #258: resting on a row reads it ahead of the preview (not by focus while the preview is open).
  const loadAhead = useListLoadAhead(context?.orgId, viewer?.id, {
    offered: peekAvailable,
    previewOpen: peekId !== null,
  });
  // Plan item 2.4 (decision 8.24): the list is a treegrid when grouped and a
  // grid when not, with the row as its one tab stop (use-request-grid.ts).
  const grouped = grouping !== "none";
  // A212: the grid walks each group's shown rows and its Show more; no page edges.
  // #564: each copy of a Request is its own grid row, nested follow-ups included.
  const gridKeys = useMemo(
    () =>
      gridKeysFor(
        groups.map((group) => ({ key: group.key, rows: group.entries, more: group.more })),
        { headers: grouped, collapsedGroups },
      ),
    [grouped, groups, collapsedGroups],
  );
  const rows = useMemo(
    () => new Map(groups.flatMap((group) => group.entries.map((entry) => [entry.key, { entry, group }] as const))),
    [groups],
  );
  const foldFollowUps = useCallback(
    (id: string, fold: boolean) => setView((previous) => withFollowUpsFolded(previous, id, fold)),
    [setView],
  );
  const grid = useRequestGrid({
    gridRef,
    scopeRef: layoutRef,
    keys: gridKeys,
    groupOf: (key) => (grouped ? (rows.get(key)?.group.key ?? groupOfKey(key)) : null),
    isCollapsed: (group) => collapsedGroups.includes(group),
    setCollapsed: (group, collapse) =>
      setView((previous) => ({
        ...previous,
        collapsedGroups: collapse
          ? [...previous.collapsedGroups.filter((key) => key !== group), group]
          : previous.collapsedGroups.filter((key) => key !== group),
      })),
    toggleSelected: (id) => selection.toggle(id, !selection.selected.some((row) => row.id === id)),
    onNavigate: (id, key) => {
      if (peekAvailable && peekIdRef.current) openPeek(id, key);
    },
    onPeek: (id, key) => {
      if (!peekAvailable) return false;
      // Space on the previewed row closes the preview; focus is already on the row.
      if (shownPeek === id) setPeekId(null);
      else openPeek(id, key);
      return true;
    },
    followUpsOf: (key) => {
      const entry = rows.get(key)?.entry;
      return entry?.followUps ? { folded: entry.folded } : null;
    },
    setFollowUpsFolded: (key, fold) => foldFollowUps(requestIdOf(key)!, fold),
  });
  const setGridActive = grid.setActive;
  const focusGridKey = grid.focusKey;
  const activeRequestId = grid.activeKey ? requestIdOf(grid.activeKey) : null;
  // #103: the shell's current Request when nothing is open; the ticked rows never count.
  usePublishHighlightedRequest(activeRequestId);
  // A filter or view change that leaves the previewed Request out of the shown rows closes the
  // preview. A change made in the preview that moves its Request out of the view does not: that
  // is no view change.
  const viewSignature = viewResets.preview(view);
  // #275: rows slide into place, Back finds the list where it was (A232), a hidden tab's return reads fresh rows.
  // A212: and a group reads the older Requests it should show (a reload, or a Show more whose read added none of its own).
  useListFeel({
    grid: gridRef,
    scroller: scrollRef,
    rows: gridKeys,
    still: viewSignature,
    href: listViewHref(view),
    scope: context && viewer ? `${context.orgId}:${viewer.id}` : null,
    orgId: context?.orgId ?? null,
    hold,
    groups,
    shownCounts: view.shownCounts,
    older,
  });
  const { peekFromMenu, closePeek, peekRow, navigation, captureOpen } = useDataTablePeek({
    peekId,
    setPeekId,
    peekIdRef,
    peekKeyRef,
    peekAvailable,
    shownPeek,
    openPeek,
    announce,
    gridKeys,
    focusGridKey,
    viewSignature,
    serverRows,
    matching,
  });
  const setFilter = useCallback(
    (id: string, value: string) => setView((previous) => withListFilter(previous, id, value)),
    [setView],
  );
  // A215: Clear all and Clear filters clear what was added, never the status pill or the page's Project.
  const clearFilters = useCallback(() => setView(withoutAddedFilters), [setView]);
  const setStatus = useCallback(
    (next: RequestStatusFilter) => setView((previous) => withListContext(previous, { status: next })),
    [setView],
  );
  const setVisibility = useCallback(
    (next: Record<string, boolean>) =>
      setView((previous) => ({
        ...previous,
        columnVisibility: {
          ...previous.columnVisibility,
          ...Object.fromEntries(
            Object.entries(next).filter(([key, value]) => value !== (columnVisibility[key] !== false)),
          ),
        },
      })),
    [setView, columnVisibility],
  );
  const setOrdering = useCallback(
    (next: typeof ordering) => setView((previous) => ({ ...previous, ordering: next, shownCounts: {} })),
    [setView],
  );
  const setGrouping = useCallback(
    (next: typeof grouping) =>
      setView((previous) => ({ ...previous, grouping: next, collapsedGroups: [], shownCounts: {} })),
    [setView],
  );
  const filterFromSummary = useCallback(
    (field: string, value: string) => {
      if (field === "status")
        setView((previous) => withListContext(previous, { status: parseRequestStatusFilter(value) }));
      else setFilter(field, value);
    },
    [setView, setFilter],
  );
  const closeSummary = useCallback(() => {
    setSummaryOpen(false);
    summaryTrigger.current?.focus();
  }, []);
  const changeSummary = useCallback((open: boolean) => {
    setSummaryOpen(open);
    if (open) setPeekId(null);
  }, []);
  // Open full page from the preview records the list's order, as Enter on the row does (captureOpen).
  const openPeekFullPage = useCallback(
    (event: ReactMouseEvent<HTMLAnchorElement>) => {
      // A new tab or window leaves this tab's detail session alone, as on the row (captureOpen).
      if (!peekId || !isSameTabRequestLink(event)) return;
      navigation.prepareDetail(peekId, {
        sequence: captureSequence(
          matching.map((row) => row.id),
          peekId,
        ),
      });
    },
    [matching, peekId, navigation],
  );
  const { restoreRequest, showOriginal, pendingRead, showGroupMore } = useDataTableView({
    view,
    setView,
    groups,
    matching,
    older,
    setGridActive,
    focusGridKey,
    announce,
    workspaceEmpty,
    filter,
    projectFilter,
    title,
    requestType,
  });
  // Rows skip renders that change nothing they show (RequestRow is memoised), so the pill calls through a ref to the
  // latest groups.
  const showOriginalRef = useRef(showOriginal);
  useLayoutEffect(() => {
    showOriginalRef.current = showOriginal;
  });
  const jumpToOriginal = useCallback((id: string) => showOriginalRef.current(id), []);
  return (
    <RequestPeekOpener value={peekFromMenu}>
      <RequestPeekLoadAhead value={loadAhead}>
        <div ref={layoutRef} className={layoutStyles.tableLayout} data-preview-table={presentation ? "" : undefined}>
          <RequestWorkspaceKeyboard
            returnHref={requestListHref(filter, projectFilter)}
            onRestoreRequest={restoreRequest}
          />
          <div
            className={layoutStyles.listAndSummary}
            data-summary-open={summaryOpen || undefined}
            data-preview-open={shownPeek ? "" : undefined}
          >
            <div className={layoutStyles.listPane} data-empty-workspace={workspaceEmpty || undefined}>
              <DataTableToolbar
                controls={!workspaceEmpty}
                data={data}
                filter={filter}
                title={title}
                project={projectFilter}
                projectAdded={view.projectAdded}
                requestType={requestType}
                matchCount={matching.length}
                columns={columns}
                columnVisibility={columnVisibility}
                ordering={ordering}
                grouping={grouping}
                summaryOpen={presentation ? summaryOpen : undefined}
                onSummaryChange={changeSummary}
                summaryTrigger={summaryTrigger}
                onFilterChange={setFilter}
                onStatusChange={setStatus}
                onVisibilityChange={setVisibility}
                onOrderingChange={setOrdering}
                onGroupingChange={setGrouping}
                onClear={clearFilters}
              />
              <div ref={scrollRef} className={layoutStyles.listScroll}>
                <DataTableRecords
                  model={model}
                  workspaceEmpty={workspaceEmpty}
                  canCreate={canCreate}
                  projectName={projectName}
                  projectFilter={projectFilter}
                  isGuest={isGuest}
                  older={older}
                  groups={groups}
                  grouped={grouped}
                  collapsedGroups={collapsedGroups}
                  grid={grid}
                  pendingRead={pendingRead}
                  showGroupMore={showGroupMore}
                  columns={columns}
                  columnVisibility={columnVisibility}
                  shownPeek={shownPeek}
                  selection={selection}
                  welcome={welcome}
                  matching={matching}
                  filter={filter}
                  clearFilters={clearFilters}
                  gridRef={gridRef}
                  captureOpen={captureOpen}
                  peekAvailable={peekAvailable}
                  groupId={groupId}
                  onShowOriginal={jumpToOriginal}
                  onFoldFollowUps={foldFollowUps}
                  presentation={presentation}
                  footer={footer}
                />
              </div>
            </div>
            {/* A231: the summary is the second panel beside the list on desktop and the bottom panel on a phone. */}
            {presentation && (
              <RequestListSummary
                open={summaryOpen}
                rows={matching}
                filter={filter}
                project={project}
                requestType={requestType}
                onFilter={filterFromSummary}
                onClose={closeSummary}
              />
            )}
            <AnimatePresence initial={false}>
              {/* One panel for the preview's life: J and K swap its content, not the panel. */}
              {shownPeek && context && viewer && (
                <RequestPeek
                  key="request-peek"
                  requestId={shownPeek}
                  serverRow={peekRow}
                  orgId={context.orgId}
                  isGuest={isGuest}
                  viewer={viewer}
                  onClose={closePeek}
                  onOpenFullPage={openPeekFullPage}
                />
              )}
            </AnimatePresence>
          </div>
          <RequestSelectionBar
            busy={selection.busy}
            count={selection.count}
            action={selection.action}
            allSelected={selection.allSelected}
            error={selection.error}
            message={selection.message}
            actions={selection.actions}
          />
        </div>
      </RequestPeekLoadAhead>
    </RequestPeekOpener>
  );
}
