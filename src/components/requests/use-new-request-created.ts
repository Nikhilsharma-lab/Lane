"use client";

import { useCallback, useState, type ContextType, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { ToastStackApi } from "@/components/arc/toast-stack/toast-stack";
import type { StableRouter } from "@/components/shell/stable-router";
import type { IntakeCloseAttempt } from "./intake-navigation-guard";
import {
  listFiltersOf,
  listViewHref,
  revealRequest,
  type SetListView,
  type useListViewSnapshot,
} from "./list-view-state";
import { requestCreatedToast } from "./request-created-toast";
import type { RequestNavigationContext } from "./request-navigation";
import { matchesListFilters, type OverviewRequest } from "@/lib/request-overview";
import { requestDetailHref, type RequestListContext } from "@/lib/request-workspace";

export function useNewRequestCreated({
  busyRef,
  cancelCheckRef,
  closeAttemptRef,
  completedRef,
  createdIdRef,
  setOpen,
  returnContextRef,
  navigation,
  router,
  pathname,
  toast,
  listSnapshot,
  setListView,
  onListRef,
}: {
  busyRef: RefObject<boolean>;
  cancelCheckRef: RefObject<(() => void) | null>;
  closeAttemptRef: RefObject<IntakeCloseAttempt | null>;
  completedRef: RefObject<boolean>;
  createdIdRef: RefObject<string | null>;
  setOpen: Dispatch<SetStateAction<boolean>>;
  returnContextRef: RefObject<RequestListContext>;
  navigation: ContextType<typeof RequestNavigationContext>;
  router: StableRouter;
  pathname: string;
  toast: ToastStackApi["toast"];
  listSnapshot: ReturnType<typeof useListViewSnapshot>;
  setListView: SetListView;
  onListRef: RefObject<boolean>;
}) {
  // #285: while the form is busy, X and Esc are holdOpen's; otherwise typed text asks "Discard what you typed?" first.
  const [busyNow, setBusyNow] = useState(false);
  const onBusyChange = useCallback((value: boolean) => {
    busyRef.current = value;
    setBusyNow(value);
  }, []);
  const onCancelCheckChange = useCallback((cancel: (() => void) | null) => {
    cancelCheckRef.current = cancel;
  }, []);
  /** X/Escape cancel a check, confirm leaving saved uploads, or hold other busy work open. */
  const holdOpen = useCallback(() => {
    if (cancelCheckRef.current) {
      cancelCheckRef.current();
      return true;
    }
    if (closeAttemptRef.current) {
      closeAttemptRef.current(() => {
        // Leave retires this saved generation without announcing completion.
        // Its owner keeps the in-flight transfer and recovery lease.
        completedRef.current = true;
        busyRef.current = false;
        setBusyNow(false);
        setOpen(false);
      });
      return true;
    }
    return busyRef.current;
  }, []);
  // saveRequest revalidates the list and the new detail path, so its response
  // already carries the created Request; the composer has already put the row
  // in the Open group through the pending overlay (plan item 2.3). A router
  // refresh would render twice.
  const onCreated = useCallback(
    (
      requestId: string,
      { open: openRequest, created, sending }: { open: boolean; created?: OverviewRequest; sending?: boolean },
    ) => {
      // #286: Create with no files closes at once while the save runs; the composer keeps its draft, and reopens with it if the save fails.
      if (sending) return setOpen(false);
      createdIdRef.current = requestId;
      completedRef.current = true;
      busyRef.current = false;
      setBusyNow(false);
      setOpen(false);
      const href = requestDetailHref(requestId, returnContextRef.current.status, returnContextRef.current.project);
      if (openRequest) {
        // #263, #285 (C22): an arrival the navigation prepared, so the new Request's page puts focus on its title.
        navigation?.prepareDetail(requestId);
        router.push(href);
        return;
      }
      // /intake is a launcher with no list to show the new Request in. As 2.3's
      // /intake page did, creating there opens the Request.
      if (pathname === "/intake") {
        toast(requestCreatedToast({}));
        navigation?.prepareDetail(requestId);
        router.push(href);
        return;
      }
      // Plan item 2.3 (S4): on the list, say when the current filters leave the
      // new Request out, and offer to show it. Filters never clear silently.
      const view = pathname === "/" && created?.id === requestId ? listSnapshot?.() : undefined;
      const hidden = Boolean(view && created && !matchesListFilters(created, listFiltersOf(view)));
      toast(
        requestCreatedToast({
          hidden,
          onOpen: () => router.push(href),
          onShow:
            view && created
              ? () => {
                  setListView((previous) => revealRequest(previous, created));
                  // The toast outlives the page. Away from the list, Show it goes back to
                  // it, in the view that holds the new Request, and the list consumes the reveal there.
                  if (onListRef.current) return;
                  const revealed = revealRequest(listSnapshot?.() ?? view, created);
                  router.push(listViewHref(revealed));
                }
              : undefined,
        }),
      );
    },
    [listSnapshot, navigation, pathname, router, setListView, toast],
  );
  return { busyNow, onBusyChange, onCancelCheckChange, holdOpen, onCreated };
}
