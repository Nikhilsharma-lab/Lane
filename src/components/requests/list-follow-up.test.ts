import { describe, expect, it } from "vitest";
import type { OverviewRequest } from "@/lib/request-overview";
import type { ListViewState } from "./list-view-state";
import { listViewModel, withRowShown } from "./list-view-model";
import { followUpHidden, landFollowUp } from "./list-follow-up";

/**
 * #565: a follow-up created from a row's menu lands on the list where the person can see it: the copy nested under
 * the Original Request they right-clicked, or, when filters hide it, after Show it widens only those filters.
 */

const view: ListViewState = {
  title: "",
  columnVisibility: {},
  localFilters: [],
  ordering: "newest",
  grouping: "status",
  collapsedGroups: [],
  foldedFollowUps: [],
  shownCounts: {},
  status: "all",
  project: "all",
  savedView: undefined,
};

const release = {
  version: 1,
  ownerId: "u",
  release: {
    exposureDate: "2026-10-01",
    audience: "All",
    evidence: "Log",
    dueDate: "2026-10-02",
    startDate: "2026-10-01",
    windowKind: "relative",
  },
  history: [],
} as unknown as OverviewRequest["releaseState"];

function request(number: number, journey: "open" | "done" | "measuring", facts: Partial<OverviewRequest> = {}) {
  return {
    id: `r${number}`,
    requestNumber: number,
    title: "Checkout drops at the payment step",
    reframedProblem: null,
    status: journey === "measuring" ? "done" : journey,
    releaseState: journey === "measuring" ? release : null,
    createdAt: new Date(Date.UTC(2026, 9, number)).toISOString(),
    creatorName: null,
    assigneeName: null,
    projectId: "p1",
    ...facts,
  } satisfies OverviewRequest;
}

/** Every row key the list draws for this view. */
const drawnKeys = (state: ListViewState, rows: OverviewRequest[]) =>
  listViewModel(state, rows).groups.flatMap((group) => group.entries.map((entry) => entry.key));

const original = request(8, "measuring");
const created = request(26, "open", { followUpOf: "r8" });

describe("landing a follow-up created from a row's menu (#565)", () => {
  it("focuses the copy nested under the original that was right-clicked, as a new row, and changes no filter", () => {
    const rows = [original, created];
    expect(followUpHidden(view, created)).toBe(false);
    const next = landFollowUp(view, { created, rowKey: "r:r8" }, rows);
    expect(next).toMatchObject({ status: "all", project: "all", title: "", reveal: "r:r8/r26", revealNew: true });
    expect(drawnKeys(next, rows)).toContain("r:r8/r26");
  });

  it("follows the copy that was right-clicked when the original is itself nested", () => {
    const top = request(3, "measuring");
    const nestedOriginal = { ...original, followUpOf: "r3" };
    const rows = [top, nestedOriginal, created];
    const next = landFollowUp(view, { created, rowKey: "r:r3/r8" }, rows);
    expect(next.reveal).toBe("r:r3/r8/r26");
    expect(drawnKeys(next, rows)).toContain("r:r3/r8/r26");
  });

  it("unfolds the original's follow-ups when the list shows it", () => {
    const earlier = request(15, "open", { followUpOf: "r8" });
    const folded = { ...view, foldedFollowUps: ["r8"] };
    const rows = [original, earlier, created];
    const next = landFollowUp(folded, { created, rowKey: "r:r8" }, rows);
    expect(next.reveal).toBe("r:r8/r26");
    expect(drawnKeys(next, rows)).not.toContain("r:r8/r26");
    // The list's reveal shows the row it names before focusing it.
    const shown = withRowShown(next, listViewModel(next, rows).groups, next.reveal!);
    expect(shown.foldedFollowUps).toEqual([]);
    expect(drawnKeys(shown, rows)).toEqual(["r:r26", "r:r15", "r:r8", "r:r8/r26", "r:r8/r15"]);
  });

  it("widens only the filters that hide it, and lands on its own copy when the original no longer shows", () => {
    const measuringOnly = { ...view, status: "measuring", title: "checkout", project: "p1" } as ListViewState;
    const rows = [original, created];
    expect(followUpHidden(measuringOnly, created)).toBe(true);
    const next = landFollowUp(measuringOnly, { created, rowKey: "r:r8" }, rows);
    expect(next).toMatchObject({ status: "open", title: "checkout", project: "p1", reveal: "r26", revealNew: true });
    expect(drawnKeys(next, rows)).toEqual(["r:r26"]);
  });
});
