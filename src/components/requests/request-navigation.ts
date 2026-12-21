"use client";

import { createContext, useContext, useMemo } from "react";
import { useRouter } from "next/navigation";
import { holdsOffline } from "@/lib/offline-navigation";
import { requestListContextFromHref, type RequestListContext } from "@/lib/request-workspace";
import {
  listViewHref,
  planListUrlSync,
  withListContext,
  withSavedView,
  type DetailSessionPatch,
  type ListUrlSyncInput,
  type ListViewState,
  type SetListView,
} from "./list-view-state";
import { settleSequence, type DetailSequence } from "./request-sequence";
import { rememberReturnFocus, takeOpenedRow } from "./list-return-focus";

type ListSelection = Partial<RequestListContext> & { savedView?: string };

type NavigationState = {
  getView: () => ListViewState;
  setView: SetListView;
  setDetailSession: (patch: DetailSessionPatch) => void;
};
type NavigationBrowser = {
  location: () => { pathname: string; search: string };
  push: (href: string) => void;
  replace: (href: string, options?: { scroll: boolean }) => void;
};
type DetailIntent = { sequence?: DetailSequence | null; button?: "previous" | "next" | null };
type LinkActivation = {
  defaultPrevented: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  currentTarget: { target?: string; hasAttribute?: (name: string) => boolean };
  preventDefault: () => void;
};

/** Native new-tab/window/download gestures never change the original workspace. */
export function isSameTabRequestLink(event: LinkActivation): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    (!event.currentTarget.target || event.currentTarget.target === "_self") &&
    !event.currentTarget.hasAttribute?.("download")
  );
}

/** One instance per workspace, shared by every navigation surface. The list URL mirror remains its only in-place writer. */
export function createRequestNavigation(state: NavigationState) {
  let generation = 0;
  let pendingPath: string | null = null;
  let listSelectionPending = false;
  let arrival: { id: string; sequence: DetailSequence | null; button: "previous" | "next" | null } | null = null;
  let cancelFocus: (() => void) | null = null;
  let rememberHistoryReturn: (() => void) | null = null;
  let previewId: string | null = null;
  let followedPreview: string | null = null;
  function invalidate() {
    // Presentation changes cancel stale work/focus, not an issued router push.
    generation += 1;
    cancelFocus?.();
    cancelFocus = null;
    arrival = null;
    state.setDetailSession({ focusTitleOnArrival: false, focusOnArrival: null });
  }
  function prepareDetail(id: string, intent: DetailIntent = {}) {
    invalidate();
    listSelectionPending = false;
    const { sequence = null, button = null } = intent;
    arrival = { id, sequence, button };
    pendingPath = `/requests/${id}`;
    state.setDetailSession({ sequence, focusTitleOnArrival: button === null, focusOnArrival: button });
  }
  function selectList(next: ListSelection, browser: NavigationBrowser) {
    const location = browser.location();
    const supersedesRoute = pendingPath !== null && pendingPath !== location.pathname;
    invalidate();
    pendingPath = null;
    listSelectionPending = true;
    // A Project chosen here (the sidebar, a Request's Project) is the page's own, never an added filter (A215).
    const context = withListContext(state.getView(), next);
    const filtered =
      next.project !== undefined && context.projectAdded ? { ...context, projectAdded: undefined } : context;
    const selected = withSavedView(filtered, next.savedView ? { id: next.savedView, filters: filtered } : null);
    // Choosing the open list again starts each group at its first 25; reopening it from another page keeps them (#275).
    state.setView(
      next.project !== undefined && location.pathname === "/" && Object.keys(selected.shownCounts).length
        ? { ...selected, shownCounts: {} }
        : selected,
    );
    if (location.pathname !== "/") {
      pendingPath = "/";
      // #275: the list's order, grouping, folds and shown counts travel with it.
      browser.push(listViewHref(state.getView()));
    } else if (supersedesRoute) {
      // A detail transition may not have committed yet. Cancel it at the current URL;
      // the mirror still holds the selected context until pending mutations settle.
      browser.replace(`${location.pathname}${location.search}`);
    }
  }
  return {
    invalidate,
    prepareDetail,
    selectList,
    /** Editing filters keeps the named view so its changed filters can be saved. Explicit list navigation clears it. */
    filterList(next: Partial<RequestListContext>, browser: NavigationBrowser) {
      selectList({ ...next, savedView: state.getView().savedView }, browser);
    },
    /** Local preview replacement/close is navigation too; an unchanged render is not, and neither is the preview
     * following a row a move focused itself (`previewFollows`). */
    previewChanged(id: string | null) {
      if (previewId === id) return;
      previewId = id;
      const followed = id !== null && id === followedPreview;
      followedPreview = null;
      if (!followed) invalidate();
    },
    /** #636: a move keeps focus on its row, and the Requests list's preview follows focus. That change is the move's
     * own, not the person going elsewhere, so it keeps the move's toasts and prompts. */
    previewFollows(id: string) {
      followedPreview = id;
    },
    planListUrl(input: Omit<ListUrlSyncInput, "current" | "localSelectionPending">) {
      // Settling a mutation must not restore the old list over a newer route
      // whose push has not reached the address bar yet.
      if (pendingPath !== null && pendingPath !== "/") {
        if (input.pathname === pendingPath) pendingPath = null;
        return { seen: input.search };
      }
      const current = state.getView();
      const href = listViewHref(current);
      // Both router state and the address bar must acknowledge the selection:
      // either can still show the previous route while its list is loading.
      if (
        input.pathname === "/" &&
        href === `/${input.search ? `?${input.search}` : ""}` &&
        href === `/${input.locationSearch}`
      )
        listSelectionPending = false;
      return planListUrlSync({ ...input, current, localSelectionPending: listSelectionPending });
    },
    onHistoryReturn(remember: () => void) {
      rememberHistoryReturn = remember;
      return () => {
        if (rememberHistoryReturn === remember) rememberHistoryReturn = null;
      };
    },
    listenForHistory(target: Pick<Window, "addEventListener" | "removeEventListener">) {
      // This workspace listener precedes the router's restore listener. A
      // detail's later listener can be unmounted before dispatch reaches it.
      const restore = (event: Event) => {
        // A loaded Request page knows its Request (previous and next may have moved it on); before it loads, the
        // list's own entry names the row it opened.
        const opened = takeOpenedRow(event);
        if (rememberHistoryReturn) rememberHistoryReturn();
        else if (opened) rememberReturnFocus(opened);
        pendingPath = null;
        listSelectionPending = false;
        invalidate();
      };
      target.addEventListener("popstate", restore);
      return () => {
        target.removeEventListener("popstate", restore);
        rememberHistoryReturn = null;
        pendingPath = null;
        listSelectionPending = false;
        invalidate();
      };
    },
    continuation() {
      const started = generation;
      return () => generation === started;
    },
    deferFocus(focus: () => void) {
      cancelFocus?.();
      const started = generation;
      let active = true;
      const frame = requestAnimationFrame(() => {
        if (!active) return;
        cancelFocus = null;
        if (generation === started) focus();
      });
      const cancel = () => {
        active = false;
        cancelAnimationFrame(frame);
      };
      cancelFocus = cancel;
      return cancel;
    },
    arrive(id: string, focus: (button: "previous" | "next" | null) => void) {
      if (arrival?.id !== id) return false;
      const target = arrival;
      arrival = null;
      pendingPath = null;
      state.setDetailSession({
        sequence: settleSequence(target.sequence),
        focusTitleOnArrival: false,
        focusOnArrival: null,
      });
      focus(target.button);
      return true;
    },
    open(href: string, browser: NavigationBrowser) {
      const list = requestListContextFromHref(href);
      if (list) {
        selectList(list, browser);
        return true;
      }
      // #269 (A127): offline, ⌘K and Search stay on this page with the offline line; nothing is prepared or moved.
      if (holdsOffline(href)) return false;
      const location = browser.location();
      if (href === location.pathname && !pendingPath) {
        invalidate();
        return false;
      }
      const request = /^\/requests\/([^/?#]+)(?:\?[^#]*)?$/.exec(href);
      if (request) prepareDetail(request[1]);
      else {
        invalidate();
        listSelectionPending = false;
        pendingPath = href.split("?")[0];
      }
      browser.push(href);
      return true;
    },
    replaceDetail(id: string, intent: DetailIntent, browser: NavigationBrowser) {
      prepareDetail(id, intent);
      browser.replace(`/requests/${id}`, { scroll: false });
    },
  };
}

type RequestNavigation = ReturnType<typeof createRequestNavigation>;
/** Bind a surface's router without giving it a separate generation or arrival store. */
export function bindRequestNavigation(controller: RequestNavigation, browser: NavigationBrowser) {
  return {
    invalidate: controller.invalidate,
    continuation: controller.continuation,
    deferFocus: controller.deferFocus,
    previewChanged: controller.previewChanged,
    previewFollows: controller.previewFollows,
    onHistoryReturn: controller.onHistoryReturn,
    prepareDetail: controller.prepareDetail,
    arrive: controller.arrive,
    selectList: (next: ListSelection) => controller.selectList(next, browser),
    filterList: (next: Partial<RequestListContext>) => controller.filterList(next, browser),
    open: (href: string) => controller.open(href, browser),
    replaceDetail: (id: string, intent: DetailIntent) => controller.replaceDetail(id, intent, browser),
    followLink(event: LinkActivation, href: string, listIntent?: Partial<RequestListContext>) {
      if (!isSameTabRequestLink(event)) return false;
      event.preventDefault();
      if (listIntent) controller.selectList(listIntent, browser);
      else controller.open(href, browser);
      return true;
    },
  };
}

export const RequestNavigationContext = createContext<RequestNavigation | null>(null);
RequestNavigationContext.displayName = "RequestNavigation";

export function useRequestNavigation() {
  const controller = useContext(RequestNavigationContext);
  const router = useRouter();
  if (!controller) throw new Error("useRequestNavigation needs RequestListViewProvider.");
  return useMemo(
    () =>
      bindRequestNavigation(controller, {
        location: () => window.location,
        push: (href) => router.push(href),
        replace: (href, options) => router.replace(href, options),
      }),
    [controller, router],
  );
}
