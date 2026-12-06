import { describe, expect, it } from "vitest";
import { createPendingMutationsStore } from "./pending-mutations-provider-store";
import { row, setup } from "./pending-mutations-fixtures";

describe("pending-mutation overlay: apply()", () => {
  it("returns the same array and row objects when nothing is pending", () => {
    const { view } = setup();
    const rows = [row("a"), row("b")];
    expect(view().apply(rows)).toBe(rows);
  });

  it("does not inspect Request ids when the overlay has no work", () => {
    const { view } = setup();
    let reads = 0;
    const rows = Array.from({ length: 200 }, (_, index) => ({
      ...row(String(index)),
      get id() {
        reads++;
        return String(index);
      },
    }));
    expect(view().apply(rows)).toBe(rows);
    expect(reads).toBe(0);
  });

  it("returns a new object only for the patched row and keeps it stable across renders", () => {
    const { view, store } = setup();
    const rows = [row("a"), row("b")];
    store.view(store.getSnapshot()).begin("a", { kind: "done", status: "done" });
    const first = view().apply(rows);
    expect(first).not.toBe(rows);
    expect(first[0]).not.toBe(rows[0]);
    expect(first[0].status).toBe("done");
    expect(first[1]).toBe(rows[1]);
    // A second render with the same server rows hands memoised rows the same object.
    const second = view().apply(rows);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(rows[1]);
  });

  it("exposes the merged patch by Request id", () => {
    const { view } = setup();
    view().begin("a", { kind: "priority", priority: "high" });
    view().begin("a", { kind: "done", status: "done" });
    expect(view().patches.a).toMatchObject({ kind: "done", status: "done", priority: "high", since: 1 });
  });
});

describe("pending-mutation overlay: clearing", () => {
  // Next commits the revalidated server row in a transition, which React can pause before committing; meanwhile a
  // store update re-renders with the props already on screen. Clearing from the paused render showed In progress
  // for one frame about a second after Mark Done.
  it("keeps showing a confirmed patch until the render that shows the server row has committed", async () => {
    const store = createPendingMutationsStore({ now: () => 1 });
    const view = () => store.view(store.getSnapshot());
    const token = view().begin("a", { kind: "done", status: "done" });
    view().confirm("a", token);
    const onScreen = row("a", { status: "in_progress" });
    const revalidated = row("a", { status: "done" });
    // The transition renders the server row, and React yields before committing it.
    expect(view().apply([revalidated])[0]).toBe(revalidated);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // A render with the committed props must still show Done.
    expect(view().apply([onScreen])[0].status).toBe("done");
    // The transition commits: the patch goes after that render, and the server row shows through.
    view().settle([revalidated]);
    expect(view().patches.a).toBeUndefined();
    expect(view().apply([revalidated])[0]).toBe(revalidated);
  });

  it("keeps a pending patch even when the server rows already show its value", () => {
    const { view, commit } = setup();
    // Undo begins while Done is pending: the stale server row still says In progress.
    view().begin("a", { kind: "undo", status: "in_progress" });
    commit([row("a", { status: "in_progress" })]);
    expect(view().patches.a).toBeDefined();
  });

  it("clears a confirmed patch only once the server rows show it, never on stale rows", () => {
    const { view, commit } = setup();
    const token = view().begin("a", { kind: "done", status: "done" });
    view().confirm("a", token);
    // The action's payload was dropped by a navigation: the rows are stale.
    const stale = commit([row("a", { status: "in_progress" })]);
    expect(stale[0].status).toBe("done");
    expect(view().patches.a).toBeDefined();
    // The next server render shows Done: the row reads the server's object, and the patch clears once it commits.
    const fresh = row("a", { status: "done" });
    expect(view().apply([fresh])[0]).toBe(fresh);
    expect(view().patches.a).toBeDefined();
    view().settle([fresh]);
    expect(view().patches.a).toBeUndefined();
  });

  it("matches priority against the saved value, never against a row without one", () => {
    const { view, commit } = setup();
    const token = view().begin("a", { kind: "priority", priority: "none" });
    view().confirm("a", token);
    // A row without priority says nothing about it: "none" is not read into it.
    expect(commit([row("a", { priority: undefined })])[0].priority).toBe("none");
    expect(view().patches.a).toBeDefined();
    commit([row("a", { priority: "none" })]);
    expect(view().patches.a).toBeUndefined();
  });

  it("lets the newest move own a field, so an Undo never falls back to Done", () => {
    const { view, commit } = setup();
    const done = view().begin("a", { kind: "done", status: "done" });
    view().confirm("a", done);
    const undo = view().begin("a", { kind: "undo", status: "in_progress" });
    view().confirm("a", undo);
    const rows = commit([row("a", { status: "in_progress" })]);
    expect(rows[0].status).toBe("in_progress");
    expect(view().apply([row("a", { status: "in_progress" })])[0].status).toBe("in_progress");
    expect(view().patches.a).toBeUndefined();
  });

  it("shows a composer insert until the server rows include it", () => {
    const { view, commit, commitOne } = setup();
    const created = row("new", { status: "open" });
    view().insert(created);
    const server = [row("a")];
    expect(commit(server).map((item) => item.id)).toEqual(["new", "a"]);
    // Request detail's row never settles the list's insert.
    expect(commitOne(row("new", { status: "open" }))).toEqual(created);
    expect(
      view()
        .apply(server)
        .map((item) => item.id),
    ).toEqual(["new", "a"]);
    expect(commit([row("new", { status: "open" }), ...server]).map((item) => item.id)).toEqual(["new", "a"]);
    expect(view().apply(server)).toBe(server);
  });

  it("applies pending changes to a composer insert before the server lists it", () => {
    const { view } = setup();
    const created = row("new", { status: "open" });
    view().insert(created);
    const token = view().begin("new", { kind: "priority", priority: "high" });
    const server = [row("a")];
    expect(view().apply(server)).toEqual([{ ...created, priority: "high" }, server[0]]);
    view().rollback("new", token);
    expect(view().apply(server)).toEqual([created, server[0]]);
  });

  it("#286: a sending Request takes its saved row under the same id, or goes when the save is refused", () => {
    const { view } = setup();
    const server = [row("a")];
    view().insert(row("new", { status: "open", sending: true }));
    expect(view().apply(server)).toEqual([row("new", { status: "open", sending: true }), server[0]]);
    view().insert(row("new", { status: "open", requestNumber: 7 }));
    expect(view().apply(server)).toEqual([row("new", { status: "open", requestNumber: 7 }), server[0]]);
    view().insert(row("refused", { status: "open", sending: true }));
    view().withdraw("refused");
    expect(
      view()
        .apply(server)
        .map((item) => item.id),
    ).toEqual(["new", "a"]);
    view().withdraw("new");
    expect(view().apply(server)).toBe(server);
  });

  it("expires an unseen composer insert even when no mutations are pending", () => {
    let clock = 0;
    const store = createPendingMutationsStore({ clock: () => clock });
    const view = () => store.view(store.getSnapshot());
    const server = [row("a")];
    view().insert(row("new", { status: "open" }));
    clock = 120_001;
    expect(view().apply(server)).toBe(server);
    view().settle(server);
    expect(store.getSnapshot().inserts).toEqual({});
  });
});

// Plan item 2.5: Request detail reads one row through applyOne. Its select must
// carry priority, or a confirmed priority patch never sees itself land.
describe("pending-mutation overlay: a Request detail row", () => {
  const detail = (priority?: "none" | "high") => ({
    id: "a",
    status: "open" as const,
    ...(priority ? { priority } : {}),
  });

  it("clears a confirmed priority patch once the detail row shows the priority", () => {
    const { view, commitOne } = setup();
    const token = view().begin("a", { kind: "priority", priority: "high" });
    view().confirm("a", token);
    expect(commitOne(detail("none")).priority).toBe("high");
    expect(view().patches.a).toBeDefined();
    const fresh = detail("high");
    expect(commitOne(fresh)).toBe(fresh);
    expect(view().patches.a).toBeUndefined();
  });

  it("keeps a confirmed priority patch for good on a row without priority, which is why detail selects it", () => {
    const { view, commitOne } = setup();
    const token = view().begin("a", { kind: "priority", priority: "high" });
    view().confirm("a", token);
    commitOne(detail());
    commitOne(detail());
    expect(view().patches.a).toBeDefined();
  });

  // High to No priority: a status-only row read in the same render (the strip's
  // slot used to pass one) must not clear the confirmed "none" before the
  // revalidated row arrives, or the stale High shows again.
  it("keeps a confirmed No priority through a status-only row until the detail row shows it", () => {
    const { view, commitOne } = setup();
    const stale = detail("high");
    const token = view().begin("a", { kind: "priority", priority: "none" });
    view().confirm("a", token);
    expect(commitOne(stale).priority).toBe("none");
    commitOne({ id: "a", status: "open" as const });
    expect(view().patches.a).toBeDefined();
    expect(view().applyOne(stale).priority).toBe("none");
    const fresh = detail("none");
    expect(commitOne(fresh)).toBe(fresh);
    expect(view().patches.a).toBeUndefined();
  });
});

// #280: a saved Edit Request shows its title, Project and labels at once, until the server row shows them.
describe("pending-mutation overlay: an edit", () => {
  const edit = {
    kind: "edit" as const,
    title: "Delivery costs show at payment",
    projectId: "p2",
    projectName: "Checkout",
    labelKeys: ["b", "a"],
  };
  it("shows the edited fields over the server row and keeps the rest", () => {
    const { view, commitOne } = setup();
    const token = view().begin("a", edit);
    expect(commitOne(row("a", { projectId: "p1", projectName: "Billing", labelKeys: ["a"] }))).toMatchObject({
      title: edit.title,
      projectId: "p2",
      projectName: "Checkout",
      labelKeys: ["b", "a"],
      status: "in_progress",
    });
    view().rollback("a", token);
    expect(commitOne(row("a", { projectId: "p1" }))).toMatchObject({ title: "Request a", projectId: "p1" });
  });
  it("clears once confirmed and the server row shows every edited field, labels compared by value", () => {
    const { view, commitOne } = setup();
    const token = view().begin("a", edit);
    view().confirm("a", token);
    const stale = row("a", { title: edit.title, projectId: "p1" });
    expect(commitOne(stale).projectId).toBe("p2");
    const saved = row("a", { title: edit.title, projectId: "p2", projectName: "Checkout", labelKeys: ["b", "a"] });
    expect(commitOne(saved)).toBe(saved);
    expect(view().patches).toEqual({});
  });
});
