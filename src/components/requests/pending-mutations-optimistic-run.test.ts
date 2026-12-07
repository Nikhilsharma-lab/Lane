import { describe, expect, it, vi } from "vitest";
import { failureToast, runOptimistic, runOptimisticBatch, type OptimisticDeps } from "./use-optimistic-action";
import { OFFLINE_ANSWER } from "@/lib/failure-messages";
import { row, setup } from "./pending-mutations-fixtures";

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
