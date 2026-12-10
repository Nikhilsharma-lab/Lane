import { matchesListFilters, type OverviewRequest } from "@/lib/request-overview";
import { listFiltersOf, revealRequest, type ListViewState } from "./list-view-state";
import { chainOf, type GridKey } from "./request-grid-keys";

/** #565: a follow-up created from a row's menu, and the copy of its Original Request that was right-clicked. */
export type CreatedFollowUp = { created: OverviewRequest; rowKey: GridKey };

/** Whether the view's filters leave the new follow-up out, so its toast offers Show it instead of focusing it. */
export const followUpHidden = (view: ListViewState, created: OverviewRequest) =>
  !matchesListFilters(created, listFiltersOf(view));

/**
 * The view that shows a follow-up created from the list, and focuses it as a new row (#565). Filters that hide it
 * widen, and only those (revealRequest). It lands on its copy nested under the original that was right-clicked while
 * every Request above that copy still shows; otherwise on its own copy.
 */
export function landFollowUp(
  view: ListViewState,
  { created, rowKey }: CreatedFollowUp,
  rows: readonly OverviewRequest[],
): ListViewState {
  const next = revealRequest(view, created);
  const filters = listFiltersOf(next);
  const above = chainOf(rowKey).map((id) => rows.find((row) => row.id === id));
  const nestedShows = above.every((row) => row && matchesListFilters(row, filters));
  return { ...next, reveal: nestedShows ? `${rowKey}/${created.id}` : created.id, revealNew: true };
}
