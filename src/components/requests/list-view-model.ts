import {
  groupRequestRows,
  matchesListFilters,
  matchesStatusView,
  requestGroupKey,
  sortRequestRows,
  visibleOriginal,
  type FinishedCounts,
  type FinishedTally,
  type ListFilters,
  type OverviewRequest,
  type RequestRowGroup,
} from "@/lib/request-overview";
import {
  finishedViewOf,
  SHOWN_STEP,
  type FinishedView,
  type RequestProjectFilter,
  type RequestStatusFilter,
} from "@/lib/request-workspace";
import { chainOf, isRequestKey, type GridKey } from "./request-grid-keys";
import type { ListViewState } from "./list-view-state";
import { captureSequence, sequencePosition, type SequencePosition } from "./request-sequence";

/** The list's filters as the view holds them: status, Project and title (the list context, A214), plus the label
 * filter, and whether the Project was added from Add filter (added-filters.ts). */
export function listFiltersOf(
  view: Pick<ListViewState, "status" | "project" | "title" | "localFilters" | "projectAdded">,
): ListFilters & Pick<ListViewState, "projectAdded"> {
  const local = (id: string) => String(view.localFilters.find((item) => item.id === id)?.value ?? "");
  return {
    status: view.status,
    project: view.project,
    title: view.title,
    requestType: local("requestType"),
    projectAdded: view.projectAdded,
  };
}

/** The finished statuses whose full counts the list read returns (requests.ts), by their status group's key. */
const FINISHED_GROUPS: Partial<Record<string, "done" | "measuring" | "closed">> = {
  "status:done": "done",
  "status:measuring": "measuring",
  "status:closed": "closed",
};

/** What the server says about the finished Requests it has not sent: each finished status's full count, and which older-finished reads have more. */
export type ListServerFacts = { finishedCounts?: FinishedCounts; olderMore?: Partial<Record<FinishedView, boolean>> };

/**
 * Spec #715 (#717): the server's finished counts within a Project filter: the workspace's on the whole list, else that
 * Project's (none of a status when the read found none). Undefined when the read sent no counts for Projects.
 */
export function finishedTallyIn(
  counts: FinishedCounts | undefined,
  project: RequestProjectFilter,
): FinishedTally | undefined {
  if (!counts || project === "all") return counts;
  return counts.byProject && (counts.byProject[project] ?? { done: 0, measuring: 0, closed: 0, due: 0 });
}

/** A finished status's count the server knows: its own, or (#717) Due soon or overdue's, a part of Measuring. */
const knownCount = (tally: FinishedTally | undefined, view: RequestStatusFilter) =>
  view === "done" || view === "measuring" || view === "closed"
    ? tally?.[view]
    : view === "due"
      ? tally?.due
      : undefined;

/**
 * Spec #715 (#717): each status view's count for the status menu, within the Project the list shows: the loaded rows
 * (the overlay already applied), or the server's count where it knows more, as the list's own group headers count.
 * All is the five journey statuses together. The title and label filters don't narrow it.
 */
export function statusViewCounts(
  project: RequestProjectFilter,
  rows: OverviewRequest[],
  finishedCounts: FinishedCounts | undefined,
  now: Date,
): Record<RequestStatusFilter, number> {
  const tally = finishedTallyIn(finishedCounts, project);
  const inProject = rows.filter((row) =>
    matchesListFilters(row, { status: "all", project, title: "", requestType: "" }, now),
  );
  const count = (view: RequestStatusFilter) =>
    Math.max(knownCount(tally, view) ?? 0, inProject.filter((row) => matchesStatusView(row, view, now)).length);
  const journey = (["open", "in_progress", "done", "measuring", "closed"] as const).map(
    (view) => [view, count(view)] as const,
  );
  return {
    all: journey.reduce((sum, [, value]) => sum + value, 0),
    ...(Object.fromEntries(journey) as Record<(typeof journey)[number][0], number>),
    due: count("due"),
  };
}

/**
 * #564: one row the list draws. A Request shows once per group: top-level (depth 0, key "r:{id}"), or nested under
 * its Original Request one level further in, keyed by the chain of ids from its top-level row ("r:{top}/…/{id}"), so
 * two copies of one Request never share a key. Selection, the preview and bulk actions go by `request.id`.
 */
export type ListRow = {
  key: string;
  request: OverviewRequest;
  depth: number;
  /** The Original Request shown elsewhere in the list, for a top-level row's "Follow-up of LAN-n" pill; else null. */
  original: OverviewRequest | null;
  /** The follow-ups that show directly under it while unfolded: its "N follow-ups" pill, none when 0. */
  followUps: number;
  /** Its follow-ups are folded away. */
  folded: boolean;
  /** The copy in the Request's own group, where a return to it or a jump to it lands. */
  isHomeCopy: boolean;
};

/**
 * One group as the list shows it: its top-level rows (`rows`) and the first of them it shows (`shown`), the rows it
 * draws (`entries`: each shown top-level row and, unless folded, the follow-ups nested under it), the row key of
 * each of its own Requests (`homes`, by id, over every top-level row, shown or not), its full count (the server's
 * for a finished status the filters don't narrow, else its own loaded Requests, never a copy from another group),
 * whether Show more has anything to add, and the older-finished read Show more calls once the loaded rows run out
 * (null when there is none). Nested copies never use up the shown 25.
 */
export type ListGroup = RequestRowGroup & {
  shown: OverviewRequest[];
  entries: ListRow[];
  homes: ReadonlyMap<string, string>;
  count: number;
  more: boolean;
  older: FinishedView | null;
};
export type ListModel = {
  filters: ListFilters;
  groups: ListGroup[];
  matching: OverviewRequest[];
  /** Each Request the list draws, once, however many copies of it show. */
  visibleRows: OverviewRequest[];
  /** Some row shows nested or with follow-ups: the list then reads as a tree, levels and all. */
  nests: boolean;
};

export { SHOWN_STEP };

/**
 * What the list shows for a view and its rows (the overlay already applied): the matching rows sorted and grouped,
 * each group's shown rows, full count and Show more (A212), and the rows a person can see (the shown rows of open
 * groups). The list, its keyboard grid, its selection and its preview all read this. Empty groups are always left
 * out (A221); a finished status with Requests only on the server is not empty. The same shape serves Status,
 * Project and Assignee grouping; no grouping is one group, "all".
 * #564: a follow-up whose Original Request is visible (loaded and matching the filters) also shows nested under it,
 * one level further in per step of the chain, and its follow-ups fold away behind the original's "N follow-ups".
 */
export function listViewModel(view: ListViewState, rows: OverviewRequest[], server: ListServerFacts = {}): ListModel {
  const filters = listFiltersOf(view);
  const visible = sortRequestRows(
    rows.filter((row) => matchesListFilters(row, filters)),
    view.ordering,
  );
  const grouped = groupRequestRows(visible, view.grouping);
  // Each visible Request's visible follow-ups, in the list's order.
  const byId = new Map(visible.map((row) => [row.id, row]));
  const followUpsOf = new Map<string, OverviewRequest[]>();
  for (const row of visible) {
    const original = visibleOriginal(row, byId);
    if (original) followUpsOf.set(original.id, [...(followUpsOf.get(original.id) ?? []), row]);
  }
  const folded = new Set(view.foldedFollowUps);
  /** A top-level row and the follow-ups nested under it, depth first; with `folds` false, folded ones too. */
  const tree = (top: OverviewRequest, groupKey: string, folds: boolean) => {
    const out: ListRow[] = [];
    const walk = (request: OverviewRequest, key: string, depth: number, chain: ReadonlySet<string>) => {
      // A chain can't loop (follow_up_of never changes, migration 0030), but a bad row must not hang the list.
      const followUps = (followUpsOf.get(request.id) ?? []).filter((row) => !chain.has(row.id));
      const isFolded = folded.has(request.id);
      out.push({
        key,
        request,
        depth,
        original: depth === 0 ? visibleOriginal(request, byId) : null,
        followUps: followUps.length,
        folded: isFolded,
        isHomeCopy: requestGroupKey(request, view.grouping) === groupKey,
      });
      if (folds && isFolded) return;
      for (const row of followUps) walk(row, `${key}/${row.id}`, depth + 1, new Set([...chain, row.id]));
    };
    walk(top, `r:${top.id}`, 0, new Set([top.id]));
    return out;
  };
  // The server counts within a Project (#717) and by status view; a title or label filter leaves the loaded rows to count.
  const tally =
    filters.title.trim() || filters.requestType ? undefined : finishedTallyIn(server.finishedCounts, filters.project);
  const groups = grouped
    .map((group): ListGroup => {
      const finished = view.grouping === "status" ? FINISHED_GROUPS[group.key] : undefined;
      const known = !finished
        ? undefined
        : filters.status === "all" || filters.status === finished
          ? tally?.[finished]
          : filters.status === "due" && finished === "measuring"
            ? tally?.due
            : undefined;
      const own = group.members.length;
      const count = Math.max(known ?? 0, own);
      // The older-finished read this group continues: its own status, or the status view it is part of. Finished
      // Requests were all picked up, so Unassigned never gains one.
      const read =
        view.grouping !== "status"
          ? group.key === "assignee:none"
            ? null
            : finishedViewOf(filters.status)
          : finished
            ? filters.status === "due"
              ? "due"
              : finished
            : null;
      const older = read && server.olderMore?.[read] && (known === undefined || own < known) ? read : null;
      const shown = group.rows.slice(0, view.shownCounts[group.key] ?? SHOWN_STEP);
      const homes = new Map(
        group.rows
          .flatMap((row) => tree(row, group.key, false))
          .filter((entry) => entry.isHomeCopy)
          .map((entry) => [entry.request.id, entry.key]),
      );
      return {
        ...group,
        shown,
        entries: shown.flatMap((row) => tree(row, group.key, true)),
        homes,
        count,
        older,
        more: shown.length < group.rows.length || older !== null,
      };
    })
    .filter((group) => group.count > 0);
  // Each matching Request once, in the order the list draws its own group: an original, then its follow-ups.
  const matching = groups.flatMap((group) => [...group.homes.keys()].map((id) => byId.get(id)!));
  const drawn = groups
    .filter((group) => view.grouping === "none" || !view.collapsedGroups.includes(group.key))
    .flatMap((group) => group.entries.map((entry) => entry.request));
  const visibleRows = [...new Map(drawn.map((row) => [row.id, row])).values()];
  const nests = groups.some((group) => group.entries.some((entry) => entry.depth > 0 || entry.followUps > 0));
  return { filters, groups, matching, visibleRows, nests };
}

/**
 * #636: where the previewed Request sits in the preview's stepper ("3 of 36"): each Request the list draws counts
 * once, nested copies too, in the list's filters and order, over the rows shown so far, so Show more raises the
 * total. Rows of a folded group or behind folded follow-ups don't count (J and K don't reach them either). Null when
 * the list doesn't draw the Request.
 */
export function previewStep(model: Pick<ListModel, "visibleRows">, requestId: string): SequencePosition | null {
  const ids = model.visibleRows.map((row) => row.id);
  return sequencePosition(captureSequence(ids, requestId), requestId);
}

/**
 * A212: Show more under a group. It shows 25 more of that group's loaded rows, and once they run out, names the
 * older-finished read to call (the read's rows then fill the shown count). Other groups never move. A count the
 * address asked for that the rows have not reached yet (a reload) is never lowered: Show more then only reads.
 */
export function showMore(view: ListViewState, group: ListGroup): { view: ListViewState; read: FinishedView | null } {
  const next = Math.max(view.shownCounts[group.key] ?? SHOWN_STEP, group.shown.length + SHOWN_STEP);
  return {
    view: { ...view, shownCounts: { ...view.shownCounts, [group.key]: next } },
    read: next > group.rows.length ? group.older : null,
  };
}

/**
 * #564: the row a target names. A row key ("r:…", one copy) names itself; a Request id names the copy in its own
 * group (ListGroup.homes), where a return to the Request or a jump to it lands. Null when the list doesn't hold it.
 */
export function rowKeyOf(groups: ListGroup[], target: string): GridKey | null {
  if (isRequestKey(target)) return target;
  for (const group of groups) {
    const key = group.homes.get(target);
    if (key) return key;
  }
  return null;
}

/**
 * The smallest change that shows a row already in the list (a return from its page, a reveal, a jump to an Original
 * Request): its group's shown count grows in steps of 25 until its top-level row is in it, a folded group unfolds,
 * and so do the follow-ups of each original above a nested copy. `target` is a Request id (its own copy) or a row
 * key (that copy, rowKeyOf). The same view comes back when the row already shows or is not in the list, so a caller
 * waiting on focus is not restarted.
 */
export function withRowShown(view: ListViewState, groups: ListGroup[], target: string): ListViewState {
  const key = rowKeyOf(groups, target);
  if (!key) return view;
  const chain = chainOf(key);
  const group = groups.find((item) => item.rows.some((row) => row.id === chain[0]));
  if (!group) return view;
  const index = group.rows.findIndex((row) => row.id === chain[0]);
  const folded = view.grouping !== "none" && view.collapsedGroups.includes(group.key);
  const above = new Set(chain.slice(0, -1));
  const foldedAbove = view.foldedFollowUps.some((id) => above.has(id));
  const shown = index < group.shown.length ? group.shown.length : Math.ceil((index + 1) / SHOWN_STEP) * SHOWN_STEP;
  if (!folded && !foldedAbove && shown === group.shown.length) return view;
  return {
    ...view,
    collapsedGroups: folded ? view.collapsedGroups.filter((item) => item !== group.key) : view.collapsedGroups,
    foldedFollowUps: foldedAbove ? view.foldedFollowUps.filter((id) => !above.has(id)) : view.foldedFollowUps,
    shownCounts: shown === group.shown.length ? view.shownCounts : { ...view.shownCounts, [group.key]: shown },
  };
}

/** #564: folds an Original Request's follow-ups away (under each of its copies), or shows them again. */
export function withFollowUpsFolded(view: ListViewState, id: string, fold: boolean): ListViewState {
  if (view.foldedFollowUps.includes(id) === fold) return view;
  return {
    ...view,
    foldedFollowUps: fold ? [...view.foldedFollowUps, id] : view.foldedFollowUps.filter((item) => item !== id),
  };
}

/**
 * What each kind of view change resets, said once. Each key changes exactly
 * when its reset should happen; column visibility and a reveal never reset
 * anything.
 */
export const viewResets = {
  /** The selection drops when what the list shows, or how, changes, or the workspace or role does. Show more only adds rows, so it keeps it. */
  selection: (view: ListViewState, scope: { orgId?: string; readOnly?: boolean }) =>
    JSON.stringify([
      scope.orgId,
      scope.readOnly ?? false,
      view.status,
      view.project,
      view.title,
      view.localFilters,
      view.ordering,
      view.grouping,
      view.collapsedGroups,
      view.foldedFollowUps,
    ]),
  /** The preview closes when a filter, order, grouping or shown-count change leaves its Request out of the shown rows. */
  preview: (view: ListViewState) =>
    JSON.stringify([
      view.status,
      view.project,
      view.title,
      view.localFilters,
      view.ordering,
      view.grouping,
      view.shownCounts,
    ]),
  /** The match count is announced after a filter change, not after a data change. */
  announcement: (view: ListViewState) => {
    const { status, project, title, requestType } = listFiltersOf(view);
    return JSON.stringify([status, project, title, requestType]);
  },
};
