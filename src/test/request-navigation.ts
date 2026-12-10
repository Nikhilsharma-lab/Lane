import { bindRequestNavigation, createRequestNavigation } from "@/components/requests/request-navigation";
import type { ListViewState } from "@/components/requests/list-view-state";

/** The production workspace navigation owner with an in-memory browser boundary. */
export function requestNavigation() {
  let view: ListViewState = {
    title: "",
    status: "all",
    project: "all",
    columnVisibility: {},
    localFilters: [],
    ordering: "newest",
    grouping: "status",
    collapsedGroups: [],
    foldedFollowUps: [],
    shownCounts: {},
  };
  const controller = createRequestNavigation({
    getView: () => view,
    setView: (next) => {
      view = typeof next === "function" ? next(view) : next;
    },
    setDetailSession: () => {},
  });
  return bindRequestNavigation(controller, {
    location: () => ({ pathname: "/", search: "" }),
    push: () => {},
    replace: () => {},
  });
}
