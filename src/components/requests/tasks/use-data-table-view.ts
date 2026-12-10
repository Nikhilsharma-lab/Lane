"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { rowKeyOf, showMore, viewResets, withRowShown, type ListGroup } from "../list-view-model";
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
  /** `target` is a Request id (its own copy) or a row key (one copy, #564). */
  const restoreRequest = useCallback(
    (target: string) => {
      const key = rowKeyOf(groups, target);
      if (!key) return;
      // Its group unfolds and shows enough to hold it. A modal may temporarily refuse row focus: an unchanged view
      // keeps this callback's inputs stable while the existing focus attempt waits, rather than restarting it.
      setView((previous) => withRowShown(previous, groups, key));
      // The returning row also takes the grid's tab stop.
      setGridActive(key);
    },
    [groups, setView, setGridActive],
  );
  // #564: "Follow-up of LAN-n" jumps to the Original Request's own row, without opening it: its group unfolds and
  // shows enough to hold it, then the row takes focus and the new-row fade-in. No read: the original is loaded.
  const jump = useRef<(() => void) | null>(null);
  useEffect(() => () => jump.current?.(), []);
  const showOriginal = useCallback(
    (id: string) => {
      const key = rowKeyOf(groups, id);
      if (!key) return;
      restoreRequest(key);
      jump.current?.();
      jump.current = focusRowWhenShown(key, (focused, row) => {
        jump.current = null;
        if (focused && row) void import("../list-motion").then((motion) => motion.fadeInRow(row));
      });
    },
    [groups, restoreRequest],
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
  // #565: a follow-up just created from a row's menu also shows the keyboard ring, after pointer use too, and the
  // new-row fade-in where it lands, so the person sees where it went.
  const reveal = view.reveal;
  const revealNew = view.revealNew ?? false;
  const revealRow = useEffectEvent((id: string) => restoreRequest(id));
  useEffect(() => {
    if (!reveal) return;
    revealRow(reveal);
    // Plan item 2.4: the row, the list's one tab stop, not its title link.
    return focusRowWhenShown(
      reveal,
      (focused, row) => {
        if (focused && row && revealNew) void import("../list-motion").then((motion) => motion.fadeInRow(row));
        setView((previous) =>
          previous.reveal === reveal ? { ...previous, reveal: undefined, revealNew: undefined } : previous,
        );
      },
      { visible: revealNew },
    );
  }, [reveal, revealNew, setView]);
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
  return { restoreRequest, showOriginal, pendingRead, showGroupMore };
}
