"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { showMore, viewResets, withRowShown, type ListGroup } from "../list-view-model";
import type { ListViewState, SetListView } from "@/components/requests/list-view-state";
import type { OverviewRequest } from "@/lib/request-overview";
import type { RequestProjectFilter, RequestStatusFilter } from "@/lib/request-workspace";
import type { Announce } from "../list-announcer";
import { matchCountText } from "../request-row-label";
import type { GridKey } from "../request-grid-keys";
import { focusRowWhenShown } from "../list-focus";
import type { OlderReads } from "./data-table";

export function useDataTableView({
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
}: {
  view: ListViewState;
  setView: SetListView;
  groups: ListGroup[];
  matching: OverviewRequest[];
  older?: OlderReads;
  setGridActive: (key: GridKey, index?: number) => void;
  focusGridKey: (key: GridKey) => void;
  announce: Announce;
  workspaceEmpty: boolean;
  filter: RequestStatusFilter;
  projectFilter: RequestProjectFilter;
  title: string;
  requestType: string;
}) {
  const restoreRequest = useCallback(
    (id: string) => {
      if (!matching.some((row) => row.id === id)) return;
      // Its group unfolds and shows enough to hold it. A modal may temporarily refuse row focus: an unchanged view
      // keeps this callback's inputs stable while the existing focus attempt waits, rather than restarting it.
      setView((previous) => withRowShown(previous, groups, id));
      // The returning row also takes the grid's tab stop.
      setGridActive(`r:${id}`);
    },
    [matching, groups, setView, setGridActive],
  );
  // A212: Show more adds 25 to its group, reading older finished Requests once the loaded ones run out. Focus moves
  // to the first row it adds (once a read brings it), where the button was, so J and K carry on from there.
  const moreFocus = useRef<{ group: string; index: number } | null>(null);
  const pendingRead = older?.pending ?? null;
  const loadOlder = older?.load;
  const showGroupMore = useCallback(
    (group: ListGroup) => {
      const { read } = showMore(view, group);
      setView((previous) => showMore(previous, group).view);
      if (read) loadOlder?.(read);
      moreFocus.current = { group: group.key, index: group.shown.length };
    },
    [view, setView, loadOlder],
  );
  useLayoutEffect(() => {
    const wanted = moreFocus.current;
    if (!wanted) return;
    const target = groups.find((group) => group.key === wanted.group)?.shown[wanted.index];
    if (!target && pendingRead) return;
    moreFocus.current = null;
    // Only while focus is still on that Show more, or was dropped with it: a person who moved on keeps their place.
    const focused = document.activeElement;
    const onMore =
      !focused ||
      focused === document.body ||
      Boolean(focused.closest(`[data-grid-row="${CSS.escape(`m:${wanted.group}`)}"]`));
    if (target && onMore) focusGridKey(`r:${target.id}`);
  }, [groups, pendingRead, focusGridKey]);
  // Plan item 2.3: "Show it" on the composer's toast moved the view to one that
  // holds the new Request. Bring it into its group's shown rows, focus it, and
  // clear the request, as the return-focus marker does.
  const reveal = view.reveal;
  const revealRow = useEffectEvent((id: string) => restoreRequest(id));
  useEffect(() => {
    if (!reveal) return;
    revealRow(reveal);
    // Plan item 2.4: the row, the list's one tab stop, not its title link.
    return focusRowWhenShown(reveal, () =>
      setView((previous) => (previous.reveal === reveal ? { ...previous, reveal: undefined } : previous)),
    );
  }, [reveal, setView]);
  // Plan item 2.4 (decision 8.11): while a filter is on, the result count is
  // announced once the person stops changing filters; removing the last one
  // says so. A count that changes only because the data did is not announced,
  // and nothing is said on the first render.
  const filterSignature = viewResets.announcement(view);
  const announcedFilters = useRef(filterSignature);
  const matchCount = matching.length;
  useEffect(() => {
    if (announcedFilters.current === filterSignature) return;
    announcedFilters.current = filterSignature;
    if (workspaceEmpty) return;
    if (filter !== "all" || projectFilter !== "all" || title || requestType)
      announce(`${matchCountText(matchCount)}.`, { key: "count", delay: 600 });
    else announce("Filters cleared.", { key: "count" });
  }, [announce, filter, filterSignature, matchCount, projectFilter, requestType, title, workspaceEmpty]);
  return { restoreRequest, pendingRead, showGroupMore };
}
