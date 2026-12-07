"use client";

import type { ProjectOption } from "@/lib/request-constants";
import type { RequestProjectFilter } from "@/lib/request-workspace";
import { openSavedView, viewInNavigation, type SavedView } from "@/lib/saved-view-nav";

/** Saved view rows share the navigation with Projects, so their ids carry a prefix. */
export const VIEW_ID = "view:";

export function sidebarViewModel({
  pathname,
  savedViews,
  openViewId,
  projectFilter,
  projects,
}: {
  pathname: string;
  savedViews: SavedView[];
  openViewId: string | undefined;
  projectFilter: RequestProjectFilter;
  projects: ProjectOption[];
}) {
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
  return { active, section, page };
}
