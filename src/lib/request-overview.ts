import { requestLabelKeys } from "./request-labels";
import {
  JOURNEY_STATUSES,
  dueSignal,
  journeyFactsOf,
  journeyStatus,
  type DueSignal,
  type Journey,
  type SavedClosure,
} from "./request-journey";
import type { ReleaseState } from "./request-release";
import type { RequestPriority, RequestType } from "./request-properties";
import type { RequestProjectFilter, RequestStatusFilter } from "./request-workspace";
import { WAITING_TO_BE_TAKEN_ON, type PickupBlock } from "@/lib/guest-submission";
import { NEEDS_PRD } from "./request-prd";

export type OverviewRequest = {
  agreementBlocked?: boolean;
  /** Why it can't be picked up yet (measurementReadiness), from the loader. */
  pickupBlockedReason?: PickupBlock | null;
  /** #534: Open, measured and without a PRD, so the row shows "Needs a PRD or brief". From the loader, which leaves
   * it false on a Guest submission waiting to be taken on: that row shows "Waiting to be taken on" instead. */
  needsPrd?: boolean;
  /** Saved reviews: open concerns and the unanswered count (#77). Optional only for older fixtures. */
  reviewState?: import("@/lib/request-reviewer-rules").ReviewState | null;
  id: string;
  /** Saved workspace-local number. Optional only for older illustrative fixtures. */
  requestNumber?: number;
  title: string;
  reframedProblem: string | null;
  status: "open" | "in_progress" | "done";
  createdAt: string;
  canEdit?: boolean;
  creatorName: string | null;
  assigneeName: string | null;
  assignedTo?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  labelKeys?: string[] | null;
  requestType?: RequestType | null;
  /** Saved triage signal. Optional only for older illustrative fixtures. */
  priority?: RequestPriority;
  /** #286: shown by the composer while saveRequest runs; the saved row, with its number, replaces it. */
  sending?: boolean;
  /** #212: a Guest submission waiting to be taken on, or taken on. Absent or null: not a Guest submission. */
  guestSubmission?: import("./guest-submission").GuestSubmissionState | null;
  /** The journey facts (#133): the release record and the closures. Absent means none saved. */
  releaseState?: ReleaseState | null;
  outcomeClosure?: SavedClosure | null;
  exceptionClosure?: SavedClosure | null;
};

/** A row's one status, read through the journey module: Open, In progress, Done, Measuring or Closed. */
export function rowJourney(row: OverviewRequest): Journey {
  return journeyStatus(journeyFactsOf(row));
}

/** The one tag a row shows while it waits on someone (#212, #534): "Waiting to be taken on", or "Needs a PRD or brief". */
export function rowBlockedTag(row: OverviewRequest): { property: "waiting" | "needs-prd"; label: string } | null {
  if (row.guestSubmission === "waiting") return { property: "waiting", label: WAITING_TO_BE_TAKEN_ON };
  return row.needsPrd ? { property: "needs-prd", label: NEEDS_PRD } : null;
}

/** A row's due tag on `now`'s UTC date: "Due in N days", "Due today", "Overdue N days" or none. */
export function rowDue(row: OverviewRequest, now: Date): DueSignal {
  return dueSignal(journeyFactsOf(row), now);
}

export type RequestSort = "newest" | "oldest" | "title";
export type RequestOrdering = RequestSort | "title_desc" | "status";
export type RequestGrouping = "none" | "status" | "project" | "assignee";
/** How many Done, Measuring and Closed Requests the reader can see in the workspace: the list read's grouped count (requests.ts). */
export type FinishedCounts = { done: number; measuring: number; closed: number };
export type RequestRowGroup = { key: string; label: string; rows: OverviewRequest[] };

/** Journey order: a row's place along Open → In progress → Done → Measuring → Closed. */
const journeyOrder = (row: OverviewRequest) =>
  JOURNEY_STATUSES.findIndex((step) => step.status === rowJourney(row).status);
const compareText = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** Stable order keeps each group's first rows predictable when names or dates match. */
export function sortRequestRows(rows: OverviewRequest[], order: RequestOrdering) {
  return [...rows].sort((a, b) => {
    let difference: number;
    if (order === "status") difference = journeyOrder(a) - journeyOrder(b);
    else if (order === "title" || order === "title_desc")
      difference = compareText(a.title, b.title) * (order === "title_desc" ? -1 : 1);
    else
      difference = (new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) * (order === "oldest" ? -1 : 1);
    return difference || compareText(a.id, b.id);
  });
}

/** Group identity comes from IDs, never a person's or Project's display name.
 * Grouped by status: one column per journey status, in journey order, empty ones included, so a finished status
 * with Requests only on the server keeps its group; the list view model leaves the empty ones out (A221). */
export function groupRequestRows(rows: OverviewRequest[], grouping: RequestGrouping): RequestRowGroup[] {
  if (grouping === "none") return [{ key: "all", label: "Requests", rows }];
  if (grouping === "status") {
    const columns = JOURNEY_STATUSES.map(({ status, label }) => ({
      key: `status:${status}`,
      label,
      rows: [] as OverviewRequest[],
    }));
    for (const row of rows) columns[journeyOrder(row)].rows.push(row);
    return columns;
  }
  const groups = new Map<string, RequestRowGroup>();
  for (const row of rows) {
    const identity = grouping === "project" ? (row.projectId ?? "none") : (row.assignedTo ?? "none");
    const key = `${grouping}:${identity}`;
    const label =
      grouping === "project"
        ? row.projectId
          ? (row.projectName ?? "Unavailable Project")
          : "No Project"
        : row.assignedTo
          ? (row.assigneeName ?? "Unknown member")
          : "Unassigned";
    const group = groups.get(key) ?? { key, label, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.key === `${grouping}:none`) return 1;
    if (b.key === `${grouping}:none`) return -1;
    return compareText(a.label, b.label) || compareText(a.key, b.key);
  });
}

/** The list's filters as DataTable applies them: the status view, the Project
 * ("all", "none" or an id), the in-list title text and the Request type ("" for any). */
export type ListFilters = {
  status: RequestStatusFilter;
  project: RequestProjectFilter;
  title: string;
  requestType: string;
};
export type ListFilterKey = keyof ListFilters;

/** Which of the list's filters leave this row out. Collapsed groups and rows past
 * a group's Show more are not filters. One function for the list and the composer's
 * hidden-by-filters toast (plan item 2.3), so they cannot disagree.
 * The status view reads the journey module, as its database twin
 * (request-journey-sql.ts) does for the rows the list pages in (#133). */
export function filtersHiding(row: OverviewRequest, filters: ListFilters, now: Date = new Date()): ListFilterKey[] {
  const hiding: ListFilterKey[] = [];
  if (!matchesStatusView(row, filters.status, now)) hiding.push("status");
  if (filters.project && filters.project !== "all" && (row.projectId ?? "none") !== filters.project)
    hiding.push("project");
  const query = filters.title.trim().toLocaleLowerCase();
  // #286 (C7): the row shows the typed title, and the search still finds a Request by its Problem to solve.
  if (
    query &&
    !row.title.toLocaleLowerCase().includes(query) &&
    !row.reframedProblem?.toLocaleLowerCase().includes(query)
  )
    hiding.push("title");
  if (
    filters.requestType &&
    !(filters.requestType === "none"
      ? requestLabelKeys(row).length === 0
      : requestLabelKeys(row).includes(filters.requestType))
  )
    hiding.push("requestType");
  return hiding;
}

export function matchesListFilters(row: OverviewRequest, filters: ListFilters, now: Date = new Date()) {
  return filtersHiding(row, filters, now).length === 0;
}

/** Whether a row belongs in a status view: its journey status, "due" for a row with a due tag, or "waiting" for a Guest submission waiting to be taken on. */
export function matchesStatusView(row: OverviewRequest, view: RequestStatusFilter, now: Date): boolean {
  if (view === "all") return true;
  if (view === "due") return rowDue(row, now).kind !== "none";
  if (view === "waiting") return row.guestSubmission === "waiting";
  return rowJourney(row).status === view;
}
