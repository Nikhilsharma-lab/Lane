"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { useRequestNavigation } from "@/components/requests/request-navigation";
import { useLoadedRequests } from "@/components/requests/list-view-state";
import type { ProjectOption } from "@/lib/request-constants";
import type { RequestProjectFilter, RequestStatusFilter } from "@/lib/request-workspace";
import type { LocalSearchSource } from "@/lib/workspace-search";
import { rowJourney } from "@/lib/request-overview";
import { preloadWorkspaceSearch } from "./workspace-search-pane-lazy";
import { holdsOffline } from "@/lib/offline-navigation";
import { afterPageLoad } from "@/lib/after-page-load";

export function useSidebarSearch({
  pathname,
  filter,
  projectFilter,
  navigation,
  dismissPeek,
  mobileOpen,
  phone,
  collapsed,
  projects,
  switchingWorkspace,
}: {
  pathname: string;
  filter: RequestStatusFilter;
  projectFilter: RequestProjectFilter;
  navigation: ReturnType<typeof useRequestNavigation>;
  dismissPeek: () => void;
  mobileOpen: boolean;
  phone: boolean;
  collapsed: boolean;
  projects: ProjectOption[];
  switchingWorkspace: boolean;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchVisited, setSearchVisited] = useState(false);
  const [previousLocation, setPreviousLocation] = useState(`${pathname}?${filter}&${projectFilter}`);
  const location = `${pathname}?${filter}&${projectFilter}`;
  if (location !== previousLocation) {
    setPreviousLocation(location);
    setSearchOpen(false);
  }
  // Plan item 2.8: the pane (and the ⌘K palette with it) loads on demand; fetch it once the page has loaded and is
  // idle, so the first / or ⌘K finds it ready. Never before `load`: on a slow phone it held the page back (after-page-load.ts).
  useEffect(() => afterPageLoad(preloadWorkspaceSearch), []);
  function openSearch() {
    navigation.invalidate();
    preloadWorkspaceSearch();
    dismissPeek();
    setSearchVisited(true);
    setSearchOpen(true);
    if (searchOpen && !mobileOpen) document.querySelector<HTMLInputElement>('#lane-main input[type="search"]')?.focus();
  }
  function closeSearch(restoreFocus = true) {
    setSearchOpen(false);
    if (restoreFocus)
      navigation.deferFocus(() => {
        const selector = phone
          ? '[aria-label="Open navigation"]'
          : collapsed
            ? "[data-sidebar-expand]"
            : '[aria-label="Search workspace"]';
        document.querySelector<HTMLButtonElement>(`button${selector}`)?.focus({ preventScroll: true });
      });
  }
  // Preview links and keyboard commands share one routing owner.
  function openFromSearch(href: string) {
    // #269 (A127): offline, the search stays open where it was; the frame's offline line says why.
    if (holdsOffline(href)) return;
    const moved = navigation.open(href);
    closeSearch(!moved);
  }
  useEffect(() => () => navigation.invalidate(), [navigation]);
  // Plan item 2.8: the loaded Requests and the sidebar's Projects, read on each keystroke for instant matches.
  const loadedRequests = useLoadedRequests();
  const loadedProjects = useRef(projects);
  useLayoutEffect(() => {
    loadedProjects.current = projects;
  }, [projects]);
  const getLoaded = useCallback(
    (): LocalSearchSource => ({
      requests: loadedRequests().map((row) => ({
        id: row.id,
        requestNumber: row.requestNumber,
        title: row.title,
        reframedProblem: row.reframedProblem,
        status: rowJourney(row).status,
        withoutResult: rowJourney(row).withoutResult,
        projectId: row.projectId ?? null,
        projectName: row.projectName ?? null,
        requestType: row.requestType ?? null,
        createdAt: row.createdAt,
      })),
      projects: loadedProjects.current.map((project) => ({
        id: project.id,
        name: project.name,
        description: project.description ?? null,
      })),
    }),
    [loadedRequests],
  );
  const searchShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (pathname.startsWith("/settings/")) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (
      event.key !== "/" ||
      event.defaultPrevented ||
      event.repeat ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      mobileOpen ||
      switchingWorkspace ||
      target?.isContentEditable ||
      target?.closest('input,textarea,select,[role="dialog"],[role="menu"],[role="textbox"]')
    )
      return;
    event.preventDefault();
    openSearch();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => searchShortcut(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  return { searchOpen, searchVisited, openSearch, closeSearch, openFromSearch, getLoaded };
}
