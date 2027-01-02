import { matchesStatusView, type StatusCounts, type ListCounts, type OverviewRequest } from "@/lib/request-overview";
import { REQUEST_STATUS_FILTERS, type RequestProjectFilter, type RequestStatusFilter } from "@/lib/request-workspace";

const NONE: StatusCounts = { open: 0, in_progress: 0, done: 0, measuring: 0, closed: 0, due: 0 };

/** #717 (decision 2 on spec #715): the server's counts for the whole list or one Project ("none": no Project). */
export function countsIn(counts: ListCounts | undefined, project: RequestProjectFilter): StatusCounts | undefined {
  if (!counts) return undefined;
  return project === "all" ? counts : (counts.projects[project] ?? NONE);
}

/**
 * #717: each status view's count within the shown Project, for the status menu. Each takes the server's count (Open
 * and In progress past the list's cap, the finished views past the newest page), or what is loaded where that is more
 * (a move the server hasn't counted yet), as the group headers do (list-view-model.ts).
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
  const count = (view: RequestStatusFilter) => (view === "all" ? 0 : Math.max(server?.[view] ?? 0, loaded(view)));
  const result = Object.fromEntries(REQUEST_STATUS_FILTERS.map((view) => [view, count(view)])) as Record<
    RequestStatusFilter,
    number
  >;
  result.all = result.open + result.in_progress + result.done + result.measuring + result.closed;
  return result;
}
