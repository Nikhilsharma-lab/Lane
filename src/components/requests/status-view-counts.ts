import { matchesStatusView, type FinishedCounts, type ListCounts, type OverviewRequest } from "@/lib/request-overview";
import { REQUEST_STATUS_FILTERS, type RequestProjectFilter, type RequestStatusFilter } from "@/lib/request-workspace";

const NONE: FinishedCounts = { done: 0, measuring: 0, closed: 0, due: 0 };

/** #717 (decision 2 on spec #715): the server's counts for the whole list or one Project ("none": no Project). */
export function countsIn(counts: ListCounts | undefined, project: RequestProjectFilter): FinishedCounts | undefined {
  if (!counts) return undefined;
  return project === "all" ? counts : (counts.projects[project] ?? NONE);
}

/**
 * #717: each status view's count within the shown Project, for the status menu. Open and In progress are the loaded
 * rows (the list loads every one of them); a finished view and Due soon or overdue take the server's count, or what is
 * loaded where that is more (a move the server hasn't counted yet), as the group headers do (list-view-model.ts).
 */
export function statusViewCounts(
  rows: OverviewRequest[],
  project: RequestProjectFilter,
  counts: ListCounts | undefined,
  now: Date,
): Record<RequestStatusFilter, number> {
  const scoped = project === "all" ? rows : rows.filter((row) => (row.projectId ?? "none") === project);
  const server = countsIn(counts, project);
  const loaded = (view: RequestStatusFilter) => scoped.filter((row) => matchesStatusView(row, view, now)).length;
  const count = (view: RequestStatusFilter) =>
    view === "done" || view === "measuring" || view === "closed" || view === "due"
      ? Math.max(server?.[view] ?? 0, loaded(view))
      : loaded(view);
  const result = Object.fromEntries(REQUEST_STATUS_FILTERS.map((view) => [view, count(view)])) as Record<
    RequestStatusFilter,
    number
  >;
  result.all = result.open + result.in_progress + result.done + result.measuring + result.closed;
  return result;
}
