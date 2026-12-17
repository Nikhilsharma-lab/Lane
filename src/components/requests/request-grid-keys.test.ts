import { describe, expect, it } from "vitest";
import {
  gridCommand,
  gridKeysFor,
  headerOf,
  listCommand,
  nextKey,
  originalKeyOf,
  requestIdOf,
  tabbableKey,
} from "./request-grid-keys";

describe("gridCommand", () => {
  it("maps the list keys", () => {
    expect(
      ["j", "ArrowDown", "k", "ArrowUp", "Home", "End", "ArrowRight", "ArrowLeft", "Enter", "x", "f"].map((key) =>
        gridCommand({ key }),
      ),
    ).toEqual([
      "next-request",
      "next",
      "previous-request",
      "previous",
      "first",
      "last",
      "expand",
      "collapse",
      "activate",
      "select",
      "filter",
    ]);
    expect(gridCommand({ key: "J", shiftKey: false })).toBe("next-request");
  });
  it("ignores modifiers, Shift letters, typing and composition", () => {
    for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const)
      expect(gridCommand({ key: "j", [modifier]: true })).toBeNull();
    expect(gridCommand({ key: "J", shiftKey: true })).toBeNull();
    expect(gridCommand({ key: "X", shiftKey: true })).toBeNull();
    expect(gridCommand({ key: "ArrowDown", shiftKey: true })).toBeNull();
    expect(gridCommand({ key: "j" }, true)).toBeNull();
    expect(gridCommand({ key: "j", isComposing: true })).toBeNull();
    expect(gridCommand({ key: "j", defaultPrevented: true })).toBeNull();
  });
  it("lets only moves repeat", () => {
    expect(gridCommand({ key: "j", repeat: true })).toBe("next-request");
    expect(gridCommand({ key: "k", repeat: true })).toBe("previous-request");
    expect(gridCommand({ key: "ArrowUp", repeat: true })).toBe("previous");
    for (const key of ["x", "Enter", "f", "Home", "ArrowRight"]) expect(gridCommand({ key, repeat: true })).toBeNull();
  });
  it("leaves the app-wide keys alone", () => {
    for (const key of ["c", "/", "?", "["]) {
      expect(gridCommand({ key, shiftKey: key === "?" })).toBeNull();
      expect(listCommand({ key, shiftKey: key === "?" })).toBeNull();
    }
  });
  // #636: Space folds and unfolds the preview beside the list; never repeated, chorded or outside the grid.
  it("folds the preview with Space on a row only", () => {
    expect(gridCommand({ key: " " })).toBe("fold-preview");
    expect(gridCommand({ key: " ", repeat: true })).toBeNull();
    expect(gridCommand({ key: " ", shiftKey: true })).toBeNull();
    expect(gridCommand({ key: " " }, true)).toBeNull();
    expect(listCommand({ key: " " })).toBeNull();
  });
  // #636: ] folds the side panel alone, as on the Request page (#635); one press, one fold.
  it("folds the side panel with ]", () => {
    expect(gridCommand({ key: "]" })).toBe("panel");
    expect(gridCommand({ key: "]", repeat: true })).toBeNull();
    expect(gridCommand({ key: "]", ctrlKey: true })).toBeNull();
    expect(gridCommand({ key: "]" }, true)).toBeNull();
  });
  // #636: Esc clears checked rows (use-request-selection.ts); it is no grid command, so it never closes the preview.
  it("gives Escape no grid command", () => {
    expect(gridCommand({ key: "Escape" })).toBeNull();
    expect(listCommand({ key: "Escape" })).toBeNull();
  });
});

describe("listCommand", () => {
  it("brings J and K back to the grid and opens the filter with F", () => {
    expect(listCommand({ key: "j" })).toBe("focus-next");
    expect(listCommand({ key: "k" })).toBe("focus-previous");
    expect(listCommand({ key: "f" })).toBe("filter");
    expect(listCommand({ key: "ArrowDown" })).toBeNull();
    expect(listCommand({ key: "f", repeat: true })).toBeNull();
    expect(listCommand({ key: "j" }, true)).toBeNull();
  });
});

const keys = ["g:status:open", "r:a", "r:b", "m:status:open", "g:status:in_progress", "r:c"];

describe("nextKey", () => {
  it("stops ↑ and ↓ on every row: headers, Requests and Show more", () => {
    expect(nextKey(keys, "g:status:open", "next")).toEqual({ key: "r:a" });
    expect(nextKey(keys, "r:b", "next")).toEqual({ key: "m:status:open" });
    expect(nextKey(keys, "m:status:open", "next")).toEqual({ key: "g:status:in_progress" });
    expect(nextKey(keys, "r:a", "previous")).toEqual({ key: "g:status:open" });
    expect(nextKey(keys, "r:b", "first")).toEqual({ key: "g:status:open" });
    expect(nextKey(keys, "r:a", "last")).toEqual({ key: "r:c" });
  });
  it("moves J and K from Request to Request, past headers and Show more (#240 decision 5)", () => {
    expect(nextKey(keys, "r:b", "next-request")).toEqual({ key: "r:c" });
    expect(nextKey(keys, "r:c", "previous-request")).toEqual({ key: "r:b" });
    expect(nextKey(keys, "g:status:open", "next-request")).toEqual({ key: "r:a" });
    expect(nextKey(keys, "m:status:open", "previous-request")).toEqual({ key: "r:b" });
    expect(nextKey(["g:status:open", "g:status:done"], "g:status:open", "next-request")).toBeNull();
  });
  it("has no page edges: the ends of the list stay put", () => {
    expect(nextKey(keys, "r:c", "next")).toBeNull();
    expect(nextKey(keys, "r:c", "next-request")).toBeNull();
    expect(nextKey(keys, "g:status:open", "previous")).toBeNull();
    expect(nextKey(keys, "r:a", "previous-request")).toBeNull();
    expect(nextKey([], "r:a", "next")).toBeNull();
  });
  it("finds a row's group header", () => {
    expect(headerOf(keys, "r:c")).toBe("g:status:in_progress");
    expect(headerOf(keys, "r:b")).toBe("g:status:open");
    expect(headerOf(keys, "m:status:open")).toBe("g:status:open");
    expect(headerOf(["r:a"], "r:a")).toBeNull();
  });
});

describe("tabbableKey", () => {
  it("keeps the active row while it is shown", () => {
    expect(tabbableKey(keys, { key: "r:b", index: 2 })).toBe("r:b");
  });
  it("falls back to the row that took its place, by index", () => {
    expect(tabbableKey(["g:status:open", "r:a", "r:c"], { key: "r:b", index: 2 })).toBe("r:c");
    expect(tabbableKey(["r:a"], { key: "r:z", index: 9 })).toBe("r:a");
    expect(tabbableKey(keys, null)).toBe("g:status:open");
    expect(tabbableKey([], null)).toBeNull();
  });
});

describe("a Request shown more than once (#564)", () => {
  const nested = ["g:status:open", "r:15", "r:15/26", "g:status:measuring", "r:8", "r:8/15", "r:8/15/26"];
  it("reads the Request each copy shows, and the row of the Original Request it nests under", () => {
    expect(nested.map(requestIdOf)).toEqual([null, "15", "26", null, "8", "15", "26"]);
    expect(nested.map(originalKeyOf)).toEqual([null, null, "r:15", null, null, "r:8", "r:8/15"]);
  });
  it("lets J and K stop on every copy, nested ones included", () => {
    expect(nextKey(nested, "r:15/26", "next-request")).toEqual({ key: "r:8" });
    expect(nextKey(nested, "r:8", "next-request")).toEqual({ key: "r:8/15" });
    expect(nextKey(nested, "r:8/15/26", "previous-request")).toEqual({ key: "r:8/15" });
  });
});

describe("gridKeysFor", () => {
  const groups = [
    { key: "status:open", rows: [{ key: "r:a" }, { key: "r:b" }], more: true },
    { key: "status:done", rows: [{ key: "r:c" }], more: false },
  ];
  it("lists each group's header, its shown rows and its Show more, skipping folded groups' rows", () => {
    expect(gridKeysFor(groups, { headers: true, collapsedGroups: [] })).toEqual([
      "g:status:open",
      "r:a",
      "r:b",
      "m:status:open",
      "g:status:done",
      "r:c",
    ]);
    expect(gridKeysFor(groups, { headers: true, collapsedGroups: ["status:open"] })).toEqual([
      "g:status:open",
      "g:status:done",
      "r:c",
    ]);
  });
  it("keeps a header whose Requests are all still on the server, so its Show more can be reached", () => {
    expect(
      gridKeysFor([{ key: "status:closed", rows: [], more: true }], { headers: true, collapsedGroups: [] }),
    ).toEqual(["g:status:closed", "m:status:closed"]);
  });
  it("gives an ungrouped list its rows and one Show more at the bottom", () => {
    expect(
      gridKeysFor([{ key: "all", rows: [{ key: "r:b" }, { key: "r:a" }], more: true }], {
        headers: false,
        collapsedGroups: ["all"],
      }),
    ).toEqual(["r:b", "r:a", "m:all"]);
  });
});
