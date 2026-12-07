import { createPendingMutationsStore } from "./pending-mutations-provider-store";
import type { OverviewRequest } from "@/lib/request-overview";

// Plan item 1.5: one overlay keyed by Request id. These tests drive the store
// and the mutation runner without a DOM: the provider and hooks only wire them
// to React, the router and the toast stack.

const row = (id: string, overrides: Partial<OverviewRequest> = {}): OverviewRequest => ({
  id,
  title: `Request ${id}`,
  reframedProblem: null,
  status: "in_progress",
  createdAt: "2026-10-01T00:00:00.000Z",
  creatorName: null,
  assigneeName: null,
  priority: "none",
  ...overrides,
});

function setup() {
  const store = createPendingMutationsStore({ now: () => 1 });
  const view = () => store.view(store.getSnapshot());
  /** A render showing these server rows (the list's) commits: what it showed settles. */
  const commit = <T extends { id: string }>(rows: T[]) => {
    const shown = view().apply(rows);
    view().settle(rows);
    return shown;
  };
  /** The same for one server row (Request detail). */
  const commitOne = <T extends { id: string }>(row: T) => {
    const shown = view().applyOne(row);
    view().settleOne(row);
    return shown;
  };
  return { store, view, commit, commitOne };
}

export { row, setup };
