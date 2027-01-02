import { describe, expect, it } from "vitest";
import type { OverviewRequest } from "@/lib/request-overview";
import type { ListViewState } from "./list-view-state";
import {
  listViewModel,
  previewStep,
  rowKeyOf,
  showMore,
  viewResets,
  withFollowUpsFolded,
  withRowShown,
  type ListModel,
} from "./list-view-model";

/**
 * #564: a Follow-up Request shows in its own group with a "Follow-up of LAN-n" button, and again, without it,
 * nested under its Original Request wherever that row shows. The list model decides every placement; these read it
 * the way the list draws it.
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

type Journey = "open" | "in_progress" | "done" | "measuring";
/** A Request named by its code ("8" is LAN-8), on a day of October: a higher day is newer. */
function request(
  number: number,
  journey: Journey,
  facts: Partial<OverviewRequest> & { day?: number } = {},
): OverviewRequest {
  const { day = number, ...rest } = facts;
  return {
    id: `r${number}`,
    requestNumber: number,
    title: `Request ${number}`,
    reframedProblem: null,
    status: journey === "measuring" ? "done" : journey,
    releaseState: journey === "measuring" ? release : null,
    createdAt: new Date(Date.UTC(2026, 9, day)).toISOString(),
    creatorName: null,
    assigneeName: null,
    ...rest,
  };
}

/** Each group as the list draws it: one line per row, stepped in per level, with its follow-up buttons. */
function drawn(model: ListModel) {
  return Object.fromEntries(
    model.groups.map((group) => [
      group.key,
      group.entries.map(
        (entry) =>
          `${"  ".repeat(entry.depth)}LAN-${entry.request.requestNumber}` +
          (entry.original ? ` [Follow-up of LAN-${entry.original.requestNumber}]` : "") +
          (entry.followUps ? ` [${entry.followUps} follow-ups${entry.folded ? ", folded" : ""}]` : ""),
      ),
    ]),
  );
}

describe("where a follow-up shows (#564)", () => {
  it("grouped by Status: an Open follow-up of a Measuring original shows in Open with its Follow-up of button, and nested without one under the original", () => {
    const rows = [request(8, "measuring"), request(15, "open", { followUpOf: "r8" })];
    expect(drawn(listViewModel(view, rows))).toEqual({
      "status:open": ["LAN-15 [Follow-up of LAN-8]"],
      "status:measuring": ["LAN-8 [1 follow-ups]", "  LAN-15"],
    });
  });
});

describe("one copy per group (#564)", () => {
  it("shows a follow-up in the same group as its original only nested", () => {
    const rows = [request(8, "measuring"), request(15, "measuring", { followUpOf: "r8" })];
    expect(drawn(listViewModel(view, rows))).toEqual({ "status:measuring": ["LAN-8 [1 follow-ups]", "  LAN-15"] });
  });
  it("with no grouping, shows a follow-up with a visible original only nested", () => {
    const rows = [request(8, "measuring"), request(15, "open", { followUpOf: "r8" }), request(9, "open")];
    expect(drawn(listViewModel({ ...view, grouping: "none" }, rows))).toEqual({
      all: ["LAN-9", "LAN-8 [1 follow-ups]", "  LAN-15"],
    });
  });
  it("follows the same rule grouped by Project and by Assignee", () => {
    const rows = [
      request(8, "measuring", { projectId: "p1", projectName: "Checkout", assignedTo: "u1", assigneeName: "Ada" }),
      request(15, "open", { followUpOf: "r8", projectId: "p1", projectName: "Checkout" }),
      request(16, "open", {
        followUpOf: "r8",
        projectId: "p2",
        projectName: "Search",
        assignedTo: "u1",
        assigneeName: "Ada",
      }),
    ];
    expect(drawn(listViewModel({ ...view, grouping: "project" }, rows))).toEqual({
      "project:p1": ["LAN-8 [2 follow-ups]", "  LAN-16", "  LAN-15"],
      "project:p2": ["LAN-16 [Follow-up of LAN-8]"],
    });
    expect(drawn(listViewModel({ ...view, grouping: "assignee" }, rows))).toEqual({
      "assignee:u1": ["LAN-8 [2 follow-ups]", "  LAN-16", "  LAN-15"],
      "assignee:none": ["LAN-15 [Follow-up of LAN-8]"],
    });
  });
  it("steps a chain LAN-8 → LAN-15 → LAN-26 in level by level, never twice in one group, even where LAN-26 shares a group with LAN-8 but not with LAN-15", () => {
    const rows = [
      request(8, "measuring"),
      request(15, "open", { followUpOf: "r8" }),
      request(26, "measuring", { followUpOf: "r15" }),
    ];
    expect(drawn(listViewModel(view, rows))).toEqual({
      "status:open": ["LAN-15 [Follow-up of LAN-8] [1 follow-ups]", "  LAN-26"],
      "status:measuring": ["LAN-8 [1 follow-ups]", "  LAN-15 [1 follow-ups]", "    LAN-26"],
    });
    expect(drawn(listViewModel({ ...view, grouping: "none" }, rows))).toEqual({
      all: ["LAN-8 [1 follow-ups]", "  LAN-15 [1 follow-ups]", "    LAN-26"],
    });
  });
});

describe("an original that isn't visible (#564, #558)", () => {
  const rows = [request(8, "measuring"), request(15, "open", { followUpOf: "r8" })];
  it("leaves the follow-up flat with no Follow-up of button when a filter hides the original", () => {
    expect(drawn(listViewModel({ ...view, status: "open" }, rows))).toEqual({ "status:open": ["LAN-15"] });
    expect(drawn(listViewModel({ ...view, title: "15" }, rows))).toEqual({ "status:open": ["LAN-15"] });
  });
  it("leaves it flat while the original isn't loaded (or the reader can't see it), and nests it once Show more loads it", () => {
    expect(drawn(listViewModel(view, [rows[1]]))).toEqual({ "status:open": ["LAN-15"] });
    expect(drawn(listViewModel(view, [rows[1], rows[0]]))).toEqual({
      "status:open": ["LAN-15 [Follow-up of LAN-8]"],
      "status:measuring": ["LAN-8 [1 follow-ups]", "  LAN-15"],
    });
  });
  it("nests nothing through a hidden original, but still nests the hidden one's visible follow-ups under each other", () => {
    const chain = [...rows, request(26, "open", { followUpOf: "r15" })];
    expect(drawn(listViewModel({ ...view, status: "open" }, chain))).toEqual({
      "status:open": ["LAN-15 [1 follow-ups]", "  LAN-26"],
    });
  });
});

describe("what counts (#564)", () => {
  it("applies the filters to nested copies, and the original's fold button counts only the follow-ups shown under it", () => {
    const rows = [
      request(8, "measuring"),
      request(15, "open", { followUpOf: "r8", title: "Mobile checkout" }),
      request(16, "open", { followUpOf: "r8", title: "Refunds" }),
      request(17, "in_progress", { followUpOf: "r8", title: "Mobile wallet" }),
    ];
    expect(drawn(listViewModel(view, rows))["status:measuring"]).toEqual([
      "LAN-8 [3 follow-ups]",
      "  LAN-17",
      "  LAN-16",
      "  LAN-15",
    ]);
    // The title filter keeps the original's own title ("Request 8") out, so search by what all four share.
    const mobile = (title: string) => rows.map((row) => (row.id === "r8" ? { ...row, title } : row));
    expect(drawn(listViewModel({ ...view, title: "mobile" }, mobile("Mobile checkout result")))).toEqual({
      "status:open": ["LAN-15 [Follow-up of LAN-8]"],
      "status:in_progress": ["LAN-17 [Follow-up of LAN-8]"],
      "status:measuring": ["LAN-8 [2 follow-ups]", "  LAN-17", "  LAN-15"],
    });
    // No follow-up shown under it: no fold button.
    expect(drawn(listViewModel({ ...view, title: "result" }, mobile("Checkout result")))).toEqual({
      "status:measuring": ["LAN-8"],
    });
  });
  it("counts each of a group's own Requests once, nested or not, never a copy from another group", () => {
    const rows = [
      request(8, "measuring"),
      request(9, "measuring", { followUpOf: "r8" }),
      request(15, "open", { followUpOf: "r8" }),
    ];
    const model = listViewModel(view, rows);
    expect(model.groups.map((group) => [group.key, group.count])).toEqual([
      ["status:open", 1],
      ["status:measuring", 2],
    ]);
    expect(model.matching.map((row) => row.id)).toEqual(["r15", "r8", "r9"]);
  });
  it("never lets nested copies use up a group's shown 25", () => {
    const followUps = Array.from({ length: 30 }, (_, index) =>
      request(100 + index, "open", { followUpOf: "r8", day: 20 }),
    );
    const others = Array.from({ length: 30 }, (_, index) => request(200 + index, "measuring", { day: 1 }));
    const model = listViewModel(view, [request(8, "measuring", { day: 2 }), ...followUps, ...others]);
    const measuring = model.groups.find((group) => group.key === "status:measuring")!;
    expect(measuring.shown).toHaveLength(25);
    expect(measuring.shown[0].id).toBe("r8");
    expect(measuring.entries).toHaveLength(25 + 30);
    expect(measuring.count).toBe(31);
    expect(measuring.more).toBe(true);
    expect(model.groups[0]).toMatchObject({ key: "status:open", count: 30, more: true });
    expect(model.groups[0].shown).toHaveLength(25);
  });
  it("re-sorts an original's follow-ups with the list's order", () => {
    const rows = [
      request(8, "measuring"),
      request(15, "open", { followUpOf: "r8", title: "Bravo" }),
      request(16, "open", { followUpOf: "r8", title: "Alpha" }),
      request(17, "open", { followUpOf: "r8", title: "Charlie" }),
    ];
    const under = (ordering: ListViewState["ordering"]) =>
      drawn(listViewModel({ ...view, ordering }, rows))["status:measuring"].slice(1);
    expect(under("newest")).toEqual(["  LAN-17", "  LAN-16", "  LAN-15"]);
    expect(under("oldest")).toEqual(["  LAN-15", "  LAN-16", "  LAN-17"]);
    expect(under("title")).toEqual(["  LAN-16", "  LAN-15", "  LAN-17"]);
  });
});

describe("folding an original's follow-ups (#564)", () => {
  const rows = [
    request(8, "measuring"),
    request(15, "open", { followUpOf: "r8" }),
    request(26, "measuring", { followUpOf: "r15" }),
  ];
  it("starts every original unfolded, and folding one hides its follow-ups under each of its copies, keeping its fold button", () => {
    const folded = withFollowUpsFolded(view, "r15", true);
    expect(folded.foldedFollowUps).toEqual(["r15"]);
    expect(drawn(listViewModel(folded, rows))).toEqual({
      "status:open": ["LAN-15 [Follow-up of LAN-8] [1 follow-ups, folded]"],
      "status:measuring": ["LAN-8 [1 follow-ups]", "  LAN-15 [1 follow-ups, folded]"],
    });
    expect(withFollowUpsFolded(folded, "r15", false).foldedFollowUps).toEqual([]);
    expect(withFollowUpsFolded(folded, "r15", true)).toBe(folded);
  });
  it("leaves what a folded original hides out of the visible rows, and drops the selection as folding a group does", () => {
    const folded = withFollowUpsFolded(view, "r8", true);
    expect(listViewModel(folded, rows).visibleRows.map((row) => row.id)).toEqual(["r15", "r26", "r8"]);
    expect(viewResets.selection(folded, {})).not.toBe(viewResets.selection(view, {}));
    expect(viewResets.preview(folded)).toBe(viewResets.preview(view));
  });
});

describe("one Request, several rows (#564)", () => {
  const rows = [
    request(8, "measuring"),
    request(15, "open", { followUpOf: "r8" }),
    request(26, "measuring", { followUpOf: "r15" }),
  ];
  it("gives each copy its own row key, built from its chain of ids, while the visible rows name each Request once", () => {
    const model = listViewModel(view, rows);
    const keys = model.groups.flatMap((group) => group.entries.map((entry) => entry.key));
    expect(keys).toEqual(["r:r15", "r:r15/r26", "r:r8", "r:r8/r15", "r:r8/r15/r26"]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(model.visibleRows.map((row) => row.id)).toEqual(["r15", "r26", "r8"]);
  });
  it("names where each Request's own copy sits, in its own group", () => {
    const model = listViewModel(view, rows);
    expect(rowKeyOf(model.groups, "r15")).toBe("r:r15");
    expect(rowKeyOf(model.groups, "r26")).toBe("r:r8/r15/r26");
    expect(rowKeyOf(model.groups, "r:r8/r15")).toBe("r:r8/r15");
    expect(rowKeyOf(model.groups, "missing")).toBeNull();
  });
});

describe("bringing an original into view (#564)", () => {
  const newer = Array.from({ length: 30 }, (_, index) => request(200 + index, "measuring", { day: 20 }));
  const rows = [request(8, "measuring", { day: 2 }), request(15, "open", { followUpOf: "r8", day: 25 }), ...newer];
  const groupsOf = (next: ListViewState) => listViewModel(next, rows).groups;
  const drawnKeys = (next: ListViewState) =>
    listViewModel(next, rows)
      .groups.filter((group) => !next.collapsedGroups.includes(group.key))
      .flatMap((group) => group.entries.map((entry) => entry.key));

  it("shows more of its group in steps of 25, and unfolds its group, until its row shows", () => {
    const folded = { ...view, collapsedGroups: ["status:measuring"] };
    const next = withRowShown(folded, groupsOf(folded), "r8");
    expect(next).toMatchObject({ collapsedGroups: [], shownCounts: { "status:measuring": 50 } });
    expect(drawnKeys(next)).toContain("r:r8");
  });
  it("unfolds the originals above a nested copy it names", () => {
    const deep = [...rows, request(26, "open", { followUpOf: "r15", day: 26 })];
    const folded = { ...view, foldedFollowUps: ["r8", "r15"] };
    const next = withRowShown(folded, listViewModel(folded, deep).groups, "r:r15/r26");
    expect(next.foldedFollowUps).toEqual(["r8"]);
    expect(withRowShown(next, listViewModel(next, deep).groups, "r:r15/r26")).toBe(next);
  });
});

describe("the preview's stepper (#636)", () => {
  const rows = [
    request(8, "measuring"),
    request(15, "open", { followUpOf: "r8" }),
    request(26, "measuring", { followUpOf: "r15" }),
  ];
  it("counts each Request once, nested copies and all, in the order the list draws them", () => {
    const model = listViewModel(view, rows);
    // Five rows show (LAN-15 and LAN-26 twice each), but three Requests.
    expect(previewStep(model, "r15")).toEqual({ index: 0, total: 3, previousId: null, nextId: "r26" });
    expect(previewStep(model, "r8")).toEqual({ index: 2, total: 3, previousId: "r26", nextId: null });
    expect(previewStep(model, "missing")).toBeNull();
  });
  it("counts the rows shown so far, so Show more raises the total", () => {
    const open = Array.from({ length: 30 }, (_, index) => request(100 + index, "open"));
    const model = listViewModel(view, open);
    expect(previewStep(model, "r129")?.total).toBe(25);
    const more = listViewModel(showMore(view, model.groups[0]).view, open);
    expect(previewStep(more, "r100")).toMatchObject({ index: 29, total: 30 });
  });
});
