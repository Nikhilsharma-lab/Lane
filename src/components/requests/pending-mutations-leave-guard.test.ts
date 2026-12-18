import { describe, expect, it, vi } from "vitest";
import { askBeforeLeavingWhileSaving } from "./pending-mutations-provider-store";
import { setup } from "./pending-mutations-fixtures";
import { runOptimistic, type OptimisticDeps } from "./use-optimistic-action";

// Lane Staging, 2026-12-17: a reload while Subscribe or a Priority change was still saving cut the save off, or read
// the page before the save landed, so the old state came back. While any change is still saving, leaving the page
// asks first.

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A beforeunload event as the browser hands it over: the prompt shows when the listener cancels it. */
function leaving() {
  return { preventDefault: vi.fn(), returnValue: undefined as unknown };
}

function depsFor(store: ReturnType<typeof setup>["store"]): OptimisticDeps {
  return {
    overlay: store.view(store.getSnapshot()),
    refresh: vi.fn(),
    notifyError: vi.fn(),
    offline: () => false,
  };
}

describe("asking before the page is left while a change is saving", () => {
  it("is quiet with nothing saving", () => {
    const { store } = setup();
    const event = leaving();
    askBeforeLeavingWhileSaving(store)(event);
    expect(store.saving()).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("asks from the press until the action answers: Subscribe, which shows no row change", async () => {
    const { store } = setup();
    const action = deferred<{ success: true }>();
    const outcome = runOptimistic(depsFor(store), {
      id: "subscription:a",
      refreshOnError: false,
      run: () => action.promise,
    });
    expect(store.saving()).toBe(true);
    const event = leaving();
    askBeforeLeavingWhileSaving(store)(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    // Older browsers show the prompt only when returnValue is set.
    expect(event.returnValue).toBe("");

    action.resolve({ success: true });
    await outcome;
    await flush();
    expect(store.saving()).toBe(false);
  });

  it("asks while a Priority change saves, and stops once a refusal or a lost answer rolled it back", async () => {
    const { store } = setup();
    const refused = deferred<{ error: string }>();
    const refusal = runOptimistic(depsFor(store), {
      id: "a",
      patch: { kind: "priority", priority: "high" },
      run: () => refused.promise,
    });
    expect(store.saving()).toBe(true);
    refused.resolve({ error: "Request not found" });
    await refusal;
    await flush();
    expect(store.saving()).toBe(false);

    const lost = deferred<never>();
    const thrown = runOptimistic(depsFor(store), {
      id: "a",
      patch: { kind: "priority", priority: "low" },
      run: () => lost.promise,
    });
    expect(store.saving()).toBe(true);
    lost.reject(new TypeError("Failed to fetch"));
    await thrown;
    await flush();
    expect(store.saving()).toBe(false);
  });

  it("keeps asking until every change on the same Request has answered, whichever answers first", async () => {
    const { store } = setup();
    const first = deferred<{ success: true }>();
    const second = deferred<{ success: true }>();
    const deps = depsFor(store);
    const one = runOptimistic(deps, {
      id: "a",
      patch: { kind: "priority", priority: "high" },
      run: () => first.promise,
    });
    const two = runOptimistic(deps, {
      id: "a",
      patch: { kind: "priority", priority: "low" },
      run: () => second.promise,
    });
    second.resolve({ success: true });
    await two;
    await flush();
    // The first change is still on its way to the database.
    expect(store.saving()).toBe(true);
    first.resolve({ success: true });
    await one;
    await flush();
    expect(store.saving()).toBe(false);
  });

  it("asks while a comment is sending, not once it is posted or dropped", () => {
    const { store, view } = setup();
    const posted = view().appendComment("a", { body: "Shipping Friday.", authorName: "Sam Lee" });
    expect(store.saving()).toBe(true);
    view().confirmComment("a", posted, { id: "c1", createdAt: new Date("2026-10-01T00:00:00Z") });
    expect(store.saving()).toBe(false);

    const dropped = view().appendComment("a", { body: "Never mind.", authorName: "Sam Lee" });
    expect(store.saving()).toBe(true);
    view().dropComment("a", dropped);
    expect(store.saving()).toBe(false);
  });
});
