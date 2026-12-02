"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Bookmark, ChartColumn, Rows3 } from "lucide-react";
import type { UserMenuWorkspaces } from "@/components/arc/user-menu/user-menu";
import { WorkspaceSidebar, type WorkspaceLinkProps } from "@/components/arc/blocks/workspace-sidebar/workspace-sidebar";
import { isSameTabRequestLink, useRequestNavigation } from "@/components/requests/request-navigation";
import { NewRequestLink } from "@/components/requests/new-request-link";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { ListAnnouncerProvider } from "@/components/requests/list-announcer";
import { useLoadedRequests, useRequestListContext } from "@/components/requests/list-view-state";
import { requestListHref } from "@/lib/request-workspace";
import type { ProjectOption } from "@/lib/request-constants";
import type { LocalSearchSource, WorkspaceSearchInput, WorkspaceSearchResponse } from "@/lib/workspace-search";
import { rowJourney } from "@/lib/request-overview";
import { FIRST_RUN_HELP } from "@/lib/first-run-help-link";
import { openSavedView, savedViewHref, viewInNavigation, type SavedView } from "@/lib/saved-view-nav";
import { preloadWorkspaceSearch, WorkspaceSearchPane } from "./workspace-search-pane-lazy";
import { SidebarControlsProvider, SidebarExpandButton } from "./sidebar-controls";
import { PageStripProvider, type PageStripCrumb } from "./page-strip";
import { useSidebarResize } from "./use-sidebar-resize";
import { useSidebarPeek } from "./use-sidebar-peek";
import { KeyboardShortcuts } from "./keyboard-shortcuts";
import { JumpBar } from "./jump-bar";
import { openShellSurface, useShellOpener } from "./shell-openers";
import { onOutsidePress, swallowPress } from "@/lib/outside-press";
import { holdsOffline } from "@/lib/offline-navigation";
import type { WorkspacePermission } from "@/lib/auth-guard";
import { afterPageLoad } from "@/lib/after-page-load";
import styles from "./workspace-shell.module.css";

export interface SidebarViewProps {
  children?: ReactNode;
  workspaceName: string;
  fullName: string;
  email: string;
  role: WorkspacePermission;
  /** #269 (A113): the account menu's Members item, as the server's role rules name it (workspace-frame.ts); none without. */
  membersLabel?: string;
  pathname: string;
  projects?: ProjectOption[];
  projectsLoading?: boolean;
  projectsError?: string | null;
  onRetryProjects?: () => void | Promise<void>;
  onDeleteProject?: (id: string) => Promise<void>;
  onCreateProject?: (name: string) => Promise<ProjectOption>;
  notifications: ReactNode;
  /** Issue #106: the ⌘K command palette. Mounted on every page, Settings included, so one ⌘K works everywhere. */
  palette?: ReactNode;
  onSignOut?: () => void | Promise<unknown>;
  /** One workspace search. The signal aborts it when a newer query replaces it (plan items 1.16 and 2.8). */
  onSearch?: (input: WorkspaceSearchInput, signal?: AbortSignal) => Promise<WorkspaceSearchResponse>;
  workspaceSwitcher?: UserMenuWorkspaces;
  /** #219: the person's own saved views, read by the (app) layout. */
  savedViews?: SavedView[];
}

const noViews: SavedView[] = [];
/** Saved view rows share the navigation with Projects, so their ids carry a prefix. */
const VIEW_ID = "view:";
const noProjects: ProjectOption[] = [];
const unavailableSearch = async (): Promise<WorkspaceSearchResponse> => ({
  success: false,
  error: { code: "search_failed", message: "Search is unavailable in this preview." },
});
// Plan item 2.0: each page's strip carries the expand control, so phones keep a way into navigation.
const expandButton = <SidebarExpandButton />;
// #268: the way into ⌘K for mouse users, under the account row.
const jumpBar = <JumpBar />;

/** Real Arc Pro workspace-sidebar, composed with Lane routes and authorized data. */
export function SidebarView({
  children,
  workspaceName,
  fullName,
  email,
  role,
  membersLabel,
  pathname,
  projects = noProjects,
  projectsLoading = false,
  projectsError,
  onRetryProjects,
  onCreateProject,
  onDeleteProject,
  notifications,
  palette,
  onSignOut,
  onSearch = unavailableSearch,
  workspaceSwitcher,
  savedViews = noViews,
}: SidebarViewProps) {
  const switchingWorkspace = Boolean(workspaceSwitcher?.pendingId);
  const { shellRef, layoutWidth, motion, collapsed, autoCollapsed, resizing, phone, expand, separator, peekWidth } =
    useSidebarResize(switchingWorkspace, true, openAutoPeek);
  // No peek while the panel slides (plan item 2.4).
  const {
    peeking,
    peekTop,
    dismiss: dismissPeek,
    show: showPeek,
    triggerEvents,
    panelEvents,
  } = useSidebarPeek(collapsed && !resizing && !motion, switchingWorkspace);
  function openAutoPeek() {
    const triggers = [...(shellRef.current?.querySelectorAll<HTMLButtonElement>("[data-sidebar-expand]") ?? [])];
    const trigger =
      triggers.find((button) => button === document.activeElement && button.getClientRects().length > 0) ??
      triggers.find((button) => button.getClientRects().length > 0 && !button.closest("[hidden],[inert]"));
    showPeek(trigger);
  }
  // #269 (A15): a press on the page beside the peek only closes it; the row, picker or composer under it never reacts.
  // It is taken before any listener on the page sees it, and a menu opened above the peek takes that press first
  // (and only closes, too). The expand control keeps its own press, which pins or reopens the peek.
  const mainRef = useRef<HTMLElement>(null);
  const pressBesidePeek = useEffectEvent((event: PointerEvent) => {
    if (!(event.target instanceof Node && mainRef.current?.contains(event.target))) return;
    if (!(event.target instanceof Element && event.target.closest("[data-sidebar-expand]"))) swallowPress(event);
    dismissPeek();
  });
  useEffect(() => {
    if (peeking) return onOutsidePress((event) => pressBesidePeek(event));
  }, [peeking]);
  // Plan items 1.7 and 1.14: the list context comes from the layout's list
  // view state (the URL only mirrors it on "/"), and the sidebar subscribes to
  // that context and the setter only, so typing in the list filter does not
  // re-render it. Fixtures without the provider fall back to the props.
  const navigation = useRequestNavigation();
  const router = useRouter();
  const membersHref = membersLabel ? "/settings/members" : undefined;
  // #258: opening the account menu fully prefetches Settings (and Members, for people who see it), as Request
  // rows do (FULL_PREFETCH in use-intent-prefetch.ts), so choosing either answers at once. Spelled here so the shell carries no module for it.
  // #259: it starts as the pointer reaches the account button or focus lands on it, and loads once while what it
  // loaded is fresh (next.config.ts staleTimes, 30 s): moving about on the button, then opening the menu, loads nothing more.
  const settingsLoadedAt = useRef(-Infinity);
  const loadSettingsAhead = useCallback(() => {
    if (performance.now() - settingsLoadedAt.current < 30_000) return;
    settingsLoadedAt.current = performance.now();
    for (const href of ["/settings/profile", membersHref])
      if (href) router.prefetch(href, { kind: "full" as PrefetchKind });
  }, [router, membersHref]);
  const listContext = useRequestListContext();
  const { status: filter, project: projectFilter, savedView: openViewId } = listContext;
  // Already on "/", a plain click on a Requests list link (All Requests, a
  // Project, No Project) changes the view in place with no request; the URL
  // follows through history.replaceState. onNavigate has already set the
  // context. Modified clicks and every other route keep navigating.
  const renderLink = useCallback(
    ({ href, onClick, ...props }: WorkspaceLinkProps) => {
      if (href === "/intake")
        return (
          <NewRequestLink
            {...props}
            onClick={(event) => {
              if (!isSameTabRequestLink(event)) return;
              navigation.invalidate();
              onClick?.(event);
            }}
          />
        );
      return (
        <Link
          href={href}
          {...props}
          onClick={(event) => {
            if (typeof href !== "string" || !isSameTabRequestLink(event)) return;
            // A saved-view row owns its filters and identity through onNavigate.
            const current = navigation.continuation();
            onClick?.(event);
            if (!current()) {
              event.preventDefault();
              return;
            }
            navigation.followLink(event, href, href === "/" ? { project: "all" } : undefined);
          }}
        />
      );
    },
    [navigation],
  );
  const [mobileOpen, setMobileOpen] = useState(false);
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
  // #269 (A123): the account menu's Keyboard shortcuts opens the ? list through the shell's opener; focus goes back to the account button.
  const showShortcuts = () =>
    openShellSurface("shortcuts", { returnFocus: document.querySelector<HTMLElement>("[data-account]") });
  // Issue #102: the palette opens search as / does. Settings has no search pane, so no opener there.
  useShellOpener("search", () => openSearch(), !pathname.startsWith("/settings/"));
  const isRequests = pathname === "/" || pathname.startsWith("/requests/");
  // #219: an open saved view is the list's place in the navigation, and its name the list's crumb.
  const viewActive = viewInNavigation(savedViews, openViewId, pathname);
  const openView = openSavedView(savedViews, openViewId);
  const active = viewActive
    ? VIEW_ID + viewActive
    : isRequests
      ? projectFilter === "all"
        ? "requests"
        : projectFilter
      : pathname;
  const project = projects.find((item) => item.id === projectFilter);
  const section = pathname.startsWith("/settings/")
    ? "Settings"
    : pathname === "/intake"
      ? "New Request"
      : (openView?.name ?? project?.name ?? (projectFilter === "none" ? "No Project" : "Requests"));
  const page =
    pathname === "/settings/profile"
      ? "Profile"
      : pathname === "/settings/members"
        ? "Members"
        : pathname.startsWith("/requests/")
          ? "Request detail"
          : pathname === "/impact"
            ? "Impact"
            : pathname === "/inbox"
              ? "Inbox"
              : null;
  // Plan item 2.0: the ancestors the topbar used to show. Each page's strip adds
  // its own name as the current crumb. Memoised, so typing in the list filter
  // does not re-render the strips (plan item 1.14).
  const listHref = requestListHref(filter, projectFilter);
  const trail = useMemo<PageStripCrumb[]>(
    () =>
      pathname === "/"
        ? []
        : [
            { label: workspaceName, href: "/" },
            ...(pathname.startsWith("/requests/")
              ? [{ label: section, href: listHref }]
              : pathname.startsWith("/settings/")
                ? [{ label: "Settings", href: "/settings/profile" }]
                : []),
          ],
    [pathname, workspaceName, section, listHref],
  );
  const frame = useMemo(() => ({ trail, expand: expandButton, link: Link }), [trail]);
  const groups = [
    {
      id: "workspace",
      name: workspaceName,
      items: [
        {
          id: "requests",
          name: role === "guest" ? "My Requests" : "All Requests",
          href: "/",
          icon: <Rows3 strokeWidth={1.75} />,
        },
        // #159: the impact Dashboard, for every role (a guest sees only their own Requests on it).
        { id: "/impact", name: "Impact", href: "/impact", icon: <ChartColumn strokeWidth={1.75} /> },
      ],
    },
    ...(savedViews.length
      ? [
          {
            id: "views",
            name: "Your views",
            items: savedViews.map((view) => ({
              id: VIEW_ID + view.id,
              name: view.name,
              href: savedViewHref(view.filters),
              icon: <Bookmark strokeWidth={1.75} />,
            })),
          },
        ]
      : []),
  ];
  // Settings has its own Arc navigation and search. Preserve all workspace state
  // above this boundary so returning to Requests restores the same view.
  if (pathname.startsWith("/settings/"))
    return (
      <PageStripProvider value={frame}>
        <main id="lane-main" tabIndex={-1}>
          {children}
        </main>
        {palette}
      </PageStripProvider>
    );
  // Plan item 2.4: the content's width (--sidebar-width) changes once per toggle while the panel slides;
  // the strips keep their expand control until an expand ends, so it leaves with the width change.
  // Pinning a visible peek keeps the panel where it already is, with no slide.
  // Plan item 2.7 (decision D6): the shell hosts the one polite region, so the bell, the list and detail all speak through it;
  // the page providers pass through. The region sits inside the shell element, as the page's did inside the page.
  return (
    <SidebarControlsProvider
      collapsed={collapsed || motion === "expanding"}
      peeking={peeking}
      expand={() => {
        const fromPeek = peeking;
        if (!autoCollapsed) dismissPeek();
        expand(fromPeek);
      }}
      {...triggerEvents}
    >
      <div
        ref={shellRef}
        className={styles.shell}
        style={
          {
            "--sidebar-width": `${layoutWidth}px`,
            "--sidebar-slide-width": `${peekWidth}px`,
            "--sidebar-peek-width": `${peekWidth}px`,
            "--sidebar-peek-top": `${peekTop}px`,
          } as CSSProperties
        }
        data-workspace-shell
        data-resizing={resizing || undefined}
        data-linear-preview-auto-collapse="true"
      >
        <ListAnnouncerProvider>
          {switchingWorkspace && (
            <span className="sr-only" role="status">
              Switching workspace…
            </span>
          )}
          <a href="#lane-main" className={styles.skip}>
            Skip to content
          </a>
          <aside
            id="lane-sidebar"
            className={styles.navigation}
            aria-label="Workspace sidebar"
            inert={switchingWorkspace || (collapsed && !peeking)}
            data-collapsed={collapsed || undefined}
            data-peeking={peeking || undefined}
            data-motion={motion ?? undefined}
            {...panelEvents}
          >
            <div className={styles.sidebarPanel} data-sidebar-panel="">
              <WorkspaceSidebar
                className={styles.sidebar}
                layoutManaged
                forceDesktopLayout
                projectTree
                workspace={{
                  id: "current",
                  name: workspaceName,
                  initial: workspaceName.trim().slice(0, 1).toUpperCase() || "L",
                }}
                user={{ name: fullName, email }}
                settingsHref="/settings/profile"
                membersHref={membersHref}
                membersLabel={membersLabel}
                onShowShortcuts={showShortcuts}
                onAccountMenuOpen={loadSettingsAhead}
                canCompose={role !== "viewer"}
                help={FIRST_RUN_HELP}
                accountAccessory={palette ? jumpBar : undefined}
                onSignOut={onSignOut}
                groups={groups}
                projects={[
                  ...projects.map((item) => ({ ...item, href: requestListHref(filter, item.id) })),
                  { id: "none", name: "No Project", href: requestListHref(filter, "none") },
                ]}
                activeId={searchOpen ? "search" : active}
                currentPage={searchOpen ? "Search" : (page ?? section)}
                loading={projectsLoading}
                error={projectsError}
                onRetry={onRetryProjects}
                onSearch={openSearch}
                searchActive={searchOpen}
                workspaces={
                  workspaceSwitcher ?? {
                    items: [{ id: "current", name: workspaceName }],
                    currentId: "current",
                    onSelect: () => {},
                  }
                }
                onDeleteProject={onDeleteProject}
                onCreateProject={
                  onCreateProject
                    ? async (name) => {
                        const created = await onCreateProject(name);
                        return { ...created, href: requestListHref("all", created.id) };
                      }
                    : undefined
                }
                onNavigate={({ id }) => {
                  dismissPeek();
                  closeSearch(false);
                  const view = id.startsWith(VIEW_ID) ? savedViews.find((item) => VIEW_ID + item.id === id) : undefined;
                  // A214: a view applies all its filters, so one saved without a title clears the title being typed.
                  if (view)
                    navigation.selectList({ ...view.filters, title: view.filters.title ?? "", savedView: view.id });
                }}
                renderLink={renderLink}
                notifications={notifications}
                onMobileOpenChange={setMobileOpen}
              />
            </div>
          </aside>
          <div {...separator} className={styles.resizeHandle} />
          <main
            ref={mainRef}
            id="lane-main"
            tabIndex={-1}
            className={styles.main}
            inert={mobileOpen || switchingWorkspace}
            aria-busy={switchingWorkspace || undefined}
          >
            <PageStripProvider value={frame}>
              <div className={styles.content} hidden={searchOpen}>
                {children}
              </div>
            </PageStripProvider>
            {searchVisited && (
              <WorkspaceSearchPane
                active={searchOpen && !mobileOpen}
                onSearch={onSearch}
                onClose={closeSearch}
                onOpen={openFromSearch}
                getLoaded={getLoaded}
              />
            )}
          </main>
          {/* Plan item 2.4: `?` lists the shortcuts on every authenticated page. */}
          <KeyboardShortcuts />
          {palette}
        </ListAnnouncerProvider>
      </div>
    </SidebarControlsProvider>
  );
}
