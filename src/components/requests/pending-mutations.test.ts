import { describe, expect, it, vi } from "vitest";
import { createPendingMutationsStore } from "./pending-mutations-provider";
import { failureToast, runOptimistic, runOptimisticBatch, type OptimisticDeps } from "./use-optimistic-action";
import type { OverviewRequest } from "@/lib/request-overview";
import { OFFLINE_ANSWER } from "@/lib/failure-messages";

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

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function depsFor(view: () => ReturnType<ReturnType<typeof setup>["view"]>) {
  return {
    overlay: view(),
    refresh: vi.fn<() => void>(),
    notifyError: vi.fn<OptimisticDeps["notifyError"]>(),
    offline: vi.fn(() => false),
  } satisfies OptimisticDeps;
}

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

describe("pending-mutation overlay: comments", () => {
  const server = (...ids: string[]) =>
    ids.map((id) => ({
      id,
      body: `Comment ${id}`,
      createdAt: new Date("2026-10-01T00:00:00Z"),
      authorName: "Sam Lee",
    }));

  function commentSetup() {
    let clock = 1_000;
    const store = createPendingMutationsStore({ now: () => 1, clock: () => clock });
    const view = () => store.view(store.getSnapshot());
    /** A render showing these server comments commits: what it showed settles. */
    const commit = <C extends { id: string }>(requestId: string, comments: C[]) => {
      const shown = view().commentsFor(requestId, comments);
      view().settleComments(requestId, comments);
      return shown;
    };
    return {
      store,
      view,
      commit,
      advance: (ms: number) => {
        clock += ms;
      },
    };
  }

  it("returns the server array untouched when nothing is pending", () => {
    const { view } = commentSetup();
    const comments = server("c1");
    expect(view().commentsFor("a", comments)).toBe(comments);
  });

  it("shows an appended comment at once, after the server's, as sending", () => {
    const { view } = commentSetup();
    const key = view().appendComment("a", { body: "New note", authorName: "Alex Morgan" });
    const shown = view().commentsFor("a", server("c1"));
    expect(shown.map((comment) => comment.id)).toEqual(["c1", key]);
    expect(shown[1]).toMatchObject({ body: "New note", authorName: "Alex Morgan", pending: "sending" });
    expect(view().unconfirmed).toBe(1);
  });

  it("keeps a confirmed comment while the server list lacks its id, then clears it after the render that shows it", () => {
    const { store, view, commit } = commentSetup();
    const key = view().appendComment("a", { body: "New note", authorName: "Alex Morgan" });
    view().confirmComment("a", key, { id: "c2", createdAt: new Date("2026-10-13T09:00:00Z") });
    expect(view().unconfirmed).toBe(0);
    // A stale render (the payload was dropped by a navigation) still shows it, now under its server id.
    const stale = commit("a", server("c1"));
    expect(stale.map((comment) => comment.id)).toEqual(["c1", "c2"]);
    expect(stale[1]).toMatchObject({ pending: "sent" });
    // The fresh render lists it: exactly one row with that id, and the pending copy clears afterwards.
    const fresh = server("c1", "c2");
    expect(view().commentsFor("a", fresh)).toBe(fresh);
    expect(
      view()
        .commentsFor("a", fresh)
        .filter((comment) => comment.id === "c2"),
    ).toHaveLength(1);
    expect(view().commentsFor("a", fresh)).toHaveLength(2);
    expect(store.getSnapshot().comments.a).toHaveLength(1);
    view().settleComments("a", fresh);
    expect(store.getSnapshot().comments).toEqual({});
  });

  it("drops a comment when addComment fails", () => {
    const { view } = commentSetup();
    const key = view().appendComment("a", { body: "New note", authorName: "Alex Morgan" });
    view().dropComment("a", key);
    const comments = server("c1");
    expect(view().commentsFor("a", comments)).toBe(comments);
  });

  it("stops showing a confirmed comment the server never lists", () => {
    const { store, view, commit, advance } = commentSetup();
    const key = view().appendComment("a", { body: "New note", authorName: "Alex Morgan" });
    view().confirmComment("a", key, { id: "c2", createdAt: new Date() });
    advance(120_001);
    const comments = server("c1");
    expect(commit("a", comments)).toBe(comments);
    expect(store.getSnapshot().comments).toEqual({});
  });

  it("leaves another Request's comments alone", () => {
    const { view } = commentSetup();
    view().appendComment("a", { body: "On a", authorName: "Alex Morgan" });
    const other = view().appendComment("b", { body: "On b", authorName: "Alex Morgan" });
    view().dropComment("a", "pending-comment-404");
    expect(
      view()
        .commentsFor("b", server())
        .map((comment) => comment.id),
    ).toEqual([other]);
    expect(view().commentsFor("a", server())).toHaveLength(1);
  });
});

describe("useOptimisticAction core", () => {
  it("applies the patch before the action resolves and keeps it after success", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const action = deferred<{ success: true }>();
    const outcome = runOptimistic(deps, {
      id: "a",
      patch: { kind: "done", status: "done" },
      run: () => action.promise,
    });
    // Same tick: the row already reads Done.
    expect(view().apply([row("a")])[0].status).toBe("done");
    action.resolve({ success: true });
    await expect(outcome).resolves.toEqual({ status: "success", value: { success: true } });
    expect(view().patches.a).toBeDefined();
    expect(deps.refresh).not.toHaveBeenCalled();
    expect(deps.notifyError).not.toHaveBeenCalled();
  });

  it("rolls back with the server message when the action returns an error", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const outcome = await runOptimistic(deps, {
      id: "a",
      patch: { kind: "done", status: "done" },
      run: async () => ({ error: "This Request is no longer In progress. Refresh to see its current state." }),
    });
    expect(outcome).toEqual({
      status: "error",
      error: "This Request is no longer In progress. Refresh to see its current state.",
      thrown: false,
    });
    expect(view().patches.a).toBeUndefined();
    expect(view().apply([row("a")])[0].status).toBe("in_progress");
    expect(deps.notifyError).toHaveBeenCalledWith(
      "This Request is no longer In progress. Refresh to see its current state.",
      expect.objectContaining({ offline: false }),
    );
    expect(deps.refresh).toHaveBeenCalledTimes(1);
  });

  it("rolls back when the action throws and hands the failure to onError", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const onError = vi.fn();
    const outcome = await runOptimistic(deps, {
      id: "a",
      patch: { kind: "pick-up", status: "in_progress" },
      run: async () => {
        throw new TypeError("Failed to fetch");
      },
      onError,
    });
    expect(outcome).toMatchObject({ status: "error", thrown: true });
    expect(view().patches.a).toBeUndefined();
    expect(onError).toHaveBeenCalledWith(
      "Check your connection and try again.",
      expect.objectContaining({ thrown: true, auth: false, offline: false }),
    );
    expect(deps.notifyError).not.toHaveBeenCalled();
  });

  it("tells onError about an ambiguous throw", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const onError = vi.fn();
    await runOptimistic(deps, {
      id: "a",
      run: async () => {
        throw new Error("401 Unauthorized");
      },
      onError,
    });
    expect(onError).toHaveBeenCalledWith(
      "Check your connection and try again.",
      expect.objectContaining({ thrown: true, auth: false }),
    );
  });

  // Critique 2.7, #397: an ended session is not a connection problem. It is said once, in the sign-in-again line.
  const ended = { error: "Your session ended. Sign in again to continue.", sessionExpired: true as const };
  it("sends a change once, rolls it back and says to sign in again when the session ended", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const run = vi.fn(async () => ended);
    const outcome = await runOptimistic(deps, { id: "a", patch: { kind: "done", status: "done" }, run });
    expect(outcome).toEqual({
      status: "error",
      error: "Your session ended. Sign in again to continue.",
      thrown: false,
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(view().patches.a).toBeUndefined();
    expect(view().apply([row("a")])[0].status).toBe("in_progress");
    expect(deps.notifyError).toHaveBeenCalledExactlyOnceWith(
      "Your session ended. Sign in again to continue.",
      expect.objectContaining({ thrown: false, auth: true, offline: false }),
    );
    const [message, detail] = deps.notifyError.mock.calls[0];
    expect(failureToast(message, detail)).toMatchObject({
      type: "error",
      title: "Couldn’t save",
      description: "Your session ended. Sign in again to continue.",
    });
  });

  it("sends a bulk move once and rolls every row back when the session ended", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const run = vi.fn(async () => ended);
    await expect(
      runOptimisticBatch(deps, { ids: ["a", "b"], patch: { kind: "done", status: "done" }, run }),
    ).resolves.toEqual({ status: "error", error: "Your session ended. Sign in again to continue.", thrown: false });
    expect(run).toHaveBeenCalledTimes(1);
    expect(view().patches).toEqual({});
  });

  it("sends Undo only after the pending Done succeeds", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const done = deferred<{ success: true }>();
    const undoRun = vi.fn(async () => ({ success: true as const, status: "in_progress" as const }));
    const doneOutcome = runOptimistic(deps, {
      id: "a",
      patch: { kind: "done", status: "done" },
      run: () => done.promise,
      waitForPending: true,
    });
    const undoOutcome = runOptimistic(deps, {
      id: "a",
      patch: { kind: "undo", status: "in_progress" },
      run: undoRun,
      waitForPending: true,
    });
    await Promise.resolve();
    expect(undoRun).not.toHaveBeenCalled();
    expect(view().apply([row("a")])[0].status).toBe("in_progress");
    done.resolve({ success: true });
    await doneOutcome;
    await expect(undoOutcome).resolves.toMatchObject({ status: "success" });
    expect(undoRun).toHaveBeenCalledTimes(1);
  });

  it("skips Undo when the Done it reverses failed", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const undoRun = vi.fn();
    const doneOutcome = runOptimistic(deps, {
      id: "a",
      patch: { kind: "done", status: "done" },
      run: async () => ({ error: "Not found" }),
      waitForPending: true,
    });
    const undoOutcome = runOptimistic(deps, {
      id: "a",
      patch: { kind: "undo", status: "in_progress" },
      run: undoRun,
      waitForPending: true,
    });
    await doneOutcome;
    await expect(undoOutcome).resolves.toEqual({ status: "skipped" });
    expect(undoRun).not.toHaveBeenCalled();
    expect(view().patches.a).toBeUndefined();
    expect(deps.notifyError).toHaveBeenCalledTimes(1);
  });

  // #260: offline, the change is never shown or sent, and the answer offers Try again for later.
  it("changes nothing and sends nothing while offline, then Try again sends it", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    deps.offline.mockReturnValue(true);
    const run = vi.fn(async () => ({ success: true }));
    const outcome = await runOptimistic(deps, { id: "a", patch: { kind: "pick-up", status: "in_progress" }, run });
    expect(outcome).toMatchObject({ status: "error", error: OFFLINE_ANSWER, offline: true });
    expect(run).not.toHaveBeenCalled();
    expect(view().patches.a).toBeUndefined();
    expect(deps.refresh).not.toHaveBeenCalled();
    expect(deps.notifyError).toHaveBeenCalledWith(OFFLINE_ANSWER, expect.objectContaining({ offline: true }));

    deps.offline.mockReturnValue(false);
    const [, failure] = deps.notifyError.mock.calls[0];
    await expect(failure!.retry()).resolves.toMatchObject({ status: "success" });
    expect(run).toHaveBeenCalledTimes(1);
    expect(view().patches.a).toBeDefined();
  });

  it("runs without an overlay outside the provider", async () => {
    const deps: OptimisticDeps = { overlay: null, refresh: vi.fn(), notifyError: vi.fn() };
    await expect(
      runOptimistic(deps, { id: "a", patch: { kind: "done", status: "done" }, run: async () => ({ success: true }) }),
    ).resolves.toMatchObject({ status: "success" });
  });
});

describe("useOptimisticBatch core", () => {
  it("moves every row at once and rolls back only the rows the server did not move", async () => {
    const { view } = setup();
    const deps = depsFor(view);
    const action = deferred<{ moved: string[]; failed: { id: string; error: string }[] }>();
    const outcome = runOptimisticBatch(deps, {
      ids: ["a", "b"],
      patch: { kind: "pick-up", status: "in_progress" },
      run: () => action.promise,
    });
    expect(
      view()
        .apply([row("a", { status: "open" }), row("b", { status: "open" })])
        .map((item) => item.status),
    ).toEqual(["in_progress", "in_progress"]);
    action.resolve({
      moved: ["a"],
      failed: [{ id: "b", error: "This Request is no longer Open. Refresh to see its current state." }],
    });
    await expect(outcome).resolves.toEqual({
      status: "success",
      moved: ["a"],
      failed: [{ id: "b", error: "This Request is no longer Open. Refresh to see its current state." }],
    });
    expect(view().patches.a).toBeDefined();
    expect(view().patches.b).toBeUndefined();
    expect(deps.refresh).toHaveBeenCalledTimes(1);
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
