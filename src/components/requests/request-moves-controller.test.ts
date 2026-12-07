import { expect, it, vi } from "vitest";
import { toastStack } from "@/test/toast-stack";
import { requestNavigation } from "@/test/request-navigation";
import type { PickupConfirmation } from "@/lib/request-reviewer-rules";
import { PRD_REQUIRED } from "@/lib/request-prd";
import { createRequestMoves, type RequestMoveActions } from "./request-moves-controller";
import { createPendingMutationsStore } from "./pending-mutations-provider";
import { createPickupConfirmation } from "./pickup-confirmation";
import { createMarkDoneUndoStore } from "./mark-done-undo";
import { runOptimistic, runOptimisticBatch, type ActionResult, type BatchResult } from "./use-optimistic-action";

function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function app() {
  const navigation = requestNavigation();
  const stack = toastStack();
  const undoStore = createMarkDoneUndoStore();
  undoStore.bind(stack.state);
  const store = createPendingMutationsStore({ now: () => 1 });
  const refresh = vi.fn(),
    announce = vi.fn(),
    afterMove = vi.fn(),
    isItLive = vi.fn(),
    notifyError = vi.fn();
  const execution = { overlay: store.view(store.getSnapshot()), refresh, notifyError };
  const calls: {
    name: keyof RequestMoveActions;
    args: unknown[];
    response: ReturnType<typeof pending<ActionResult & BatchResult>>;
  }[] = [];
  const action =
    (name: keyof RequestMoveActions) =>
    (...args: unknown[]) => {
      const response = pending<ActionResult & BatchResult>();
      calls.push({ name, args, response });
      return response.promise;
    };
  const actions: RequestMoveActions = {
    markDone: action("markDone"),
    pickUpRequest: action("pickUpRequest"),
    undoMarkDone: action("undoMarkDone"),
    setRequestPriority: action("setRequestPriority"),
    pickUpRequests: action("pickUpRequests"),
    markDoneMany: action("markDoneMany"),
  };
  let asked: PickupConfirmation | null = null;
  const confirmation = createPickupConfirmation((next) => {
    asked = next;
  });
  const busy = new Set<string>();
  const bind = () =>
    createRequestMoves({
      orgId: "org1",
      ...stack,
      undoStore,
      actions,
      busy,
      announce,
      afterMove,
      isItLive,
      refresh,
      copyText: async () => true,
      confirmPickup: confirmation.confirm,
      optimistic: (options) => runOptimistic(execution, options),
      continuation: navigation.continuation,
      optimisticBatch: (options) => runOptimisticBatch(execution, options),
    });
  return {
    moves: bind(),
    bind,
    navigation,
    stack,
    undoStore,
    confirmation,
    asked: () => asked,
    calls,
    refresh,
    announce,
    afterMove,
    isItLive,
    notifyError,
    release: (id: string, run: () => Promise<ActionResult>) =>
      runOptimistic(execution, { id, run, onError: () => {}, refreshOnError: false }),
    shown: (id = "r1", status = "open") => store.view(store.getSnapshot()).applyOne({ id, status }),
    sent: async (index = 0) => {
      await vi.waitFor(() => expect(calls.length).toBeGreaterThan(index));
      return calls[index];
    },
  };
}

const request = { id: "r1", name: "LAN-1", reviewState: { concerns: [], unanswered: 1 } };

it("navigation while pickup confirmation waits cancels before any patch or submission", async () => {
  const a = app();
  const move = a.moves.move(request, "pick-up");
  expect(a.asked()?.title).toBe("Pick up anyway?");
  a.navigation.selectList({ project: "other" });
  a.confirmation.settle(true);
  // Give an incorrectly submitted action an answer so the failure is an assertion, not a timeout.
  await new Promise((resolve) => setTimeout(resolve, 0));
  a.calls[0]?.response.resolve({ success: true });
  expect(await move).toEqual({ status: "cancelled" });
  expect(a.calls).toEqual([]);
  expect(a.shown().status).toBe("open");
  expect(a.announce).not.toHaveBeenCalled();
});

it("a submitted Done settles after navigation without opening an old prompt", async () => {
  const a = app();
  const move = a.moves.move(request, "done");
  const call = await a.sent();
  a.navigation.selectList({ project: "other" });
  call.response.resolve({ success: true });
  expect(await move).toMatchObject({ status: "success" });
  expect(a.shown("r1", "in_progress").status).toBe("done");
  expect(a.isItLive).not.toHaveBeenCalled();
});

it.each(["r2", null])(
  "replacing or closing preview r1 (%s) keeps settlement and explicit Undo without stale presentation",
  async (next) => {
    const a = app();
    a.navigation.previewChanged("r1");
    const move = a.moves.move(request, "done");
    const call = await a.sent();
    a.navigation.previewChanged(next);
    // Returning to the same preview must not revive its earlier invocation.
    a.navigation.previewChanged("r1");
    call.response.resolve({ success: true });
    expect(await move).toMatchObject({ status: "success" });
    expect(a.shown("r1", "in_progress").status).toBe("done");
    expect(a.isItLive).not.toHaveBeenCalled();
    a.undoStore.get()!.undo();
    const reverse = await a.sent(1);
    expect(reverse.name).toBe("undoMarkDone");
    reverse.response.resolve({ success: true });
    await vi.waitFor(() => expect(a.stack.toasts[0].title).toBe("Back to In progress"));
    expect(a.afterMove).toHaveBeenCalledTimes(1);
    expect(a.shown("r1", "done").status).toBe("in_progress");
  },
);

it("an unchanged preview keeps its pending confirmation but a replacement cancels before submission", async () => {
  const a = app();
  a.navigation.previewChanged("r1");
  const move = a.moves.move(request, "pick-up");
  a.navigation.previewChanged("r1");
  a.confirmation.settle(true);
  (await a.sent()).response.resolve({ success: true });
  expect(await move).toMatchObject({ status: "success" });

  const abandoned = a.moves.move({ ...request, id: "r2" }, "pick-up");
  a.navigation.previewChanged("r2");
  a.confirmation.settle(true);
  expect(await abandoned).toEqual({ status: "cancelled" });
  expect(a.calls).toHaveLength(1);
  expect(a.shown("r2").status).toBe("open");
});

it("a late pickup failure rolls back and refreshes without announcing into a new view", async () => {
  const a = app();
  const move = a.moves.move({ id: "r1", name: "LAN-1" }, "pick-up");
  const call = await a.sent();
  a.navigation.selectList({ project: "other" });
  call.response.reject(new Error("offline"));
  expect(await move).toMatchObject({ status: "error", thrown: true });
  expect(a.shown().status).toBe("open");
  expect(a.refresh).toHaveBeenCalledTimes(1);
  expect(a.notifyError).not.toHaveBeenCalled();
  expect(a.stack.toasts).toEqual([]);
  expect(a.announce.mock.calls.map((call) => call[0])).toEqual(["Picked up. The Request is now In progress."]);
});

it.each([false, true])(
  "a late Done failure ends Undo and settles only its existing toast (dismissed: %s)",
  async (dismissed) => {
    const a = app();
    const move = a.moves.move(request, "done");
    const call = await a.sent();
    if (dismissed) a.stack.dismiss();
    a.navigation.selectList({ project: "other" });
    call.response.resolve({ error: "This Request changed." });
    await move;
    expect(a.undoStore.get()).toBeNull();
    expect(a.shown("r1", "in_progress").status).toBe("in_progress");
    if (dismissed) expect(a.stack.toasts).toEqual([]);
    else
      expect(a.stack.toasts[0]).toMatchObject({
        title: "Couldn’t save",
        action: expect.objectContaining({ label: "Try again" }),
      });
  },
);

it("a retained explicit Undo still works after navigation but never restores the old row's focus", async () => {
  const a = app();
  const move = a.moves.move(request, "done");
  (await a.sent()).response.resolve({ success: true });
  await move;
  const undo = a.undoStore.get()!.undo;
  a.navigation.selectList({ project: "other" });
  undo();
  const reverse = await a.sent(1);
  expect(reverse.name).toBe("undoMarkDone");
  a.navigation.selectList({ project: "all" });
  reverse.response.resolve({ success: true });
  await vi.waitFor(() => expect(a.stack.toasts[0].title).toBe("Back to In progress"));
  expect(a.afterMove).toHaveBeenCalledTimes(1);
  expect(a.shown("r1", "done").status).toBe("in_progress");
});

it("mixed readiness asks once for ready Requests and keeps partial saved moves with all failure reasons", async () => {
  const a = app();
  const targets = [
    { ...request, status: "open" as const, requester: null },
    {
      ...request,
      id: "r2",
      name: "LAN-2",
      status: "open" as const,
      pickupBlockedReason: { code: "plan" as const, reason: "Add a current value." },
      requester: "Ana",
    },
    { ...request, id: "r3", name: "LAN-3", status: "open" as const, requester: null },
  ];
  const onStart = vi.fn();
  const move = a.moves.moveMany(targets, "pick-up", { isGuest: false, current: () => true, onStart });
  expect(a.asked()?.requests.map((item) => item.name)).toEqual(["LAN-1", "LAN-3"]);
  expect(a.calls).toHaveLength(0);
  a.confirmation.settle(true);
  const call = await a.sent();
  expect(call.name).toBe("pickUpRequests");
  expect(call.args).toEqual([["r1", "r3"], { orgId: "org1" }]);
  expect(onStart).toHaveBeenCalledExactlyOnceWith(2);
  expect(a.shown("r1").status).toBe("in_progress");
  expect(a.shown("r2").status).toBe("open");
  call.response.resolve({ moved: ["r1"], failed: [{ id: "r3", error: "This Request is no longer Open." }] });
  expect(await move).toEqual({
    status: "success",
    moved: ["r1"],
    failed: [
      { id: "r3", error: "This Request is no longer Open." },
      { id: "r2", error: "LAN-2: Ask Ana to add current values before pickup." },
    ],
    notReadyOnly: false,
    detached: false,
  });
  expect(a.shown("r1").status).toBe("in_progress");
  expect(a.shown("r3").status).toBe("open");
  expect(a.calls).toHaveLength(1);
  expect(a.refresh).toHaveBeenCalledTimes(1);
});

it("a second invocation across a harmless rebind cannot replace the first pickup confirmation", async () => {
  const a = app();
  const first = a.moves.move(request, "pick-up");
  const second = a.bind().move(request, "pick-up");
  a.confirmation.settle(true);
  (await a.sent()).response.resolve({ success: true });
  expect(await first).toMatchObject({ status: "success" });
  expect(await second).toEqual({ status: "busy" });
  expect(a.calls).toHaveLength(1);
});

it("bulk Done owns one independent Undo for moved IDs and preserves partial reversals without replay", async () => {
  const a = app();
  const single = a.moves.move({ id: "single", name: "LAN-9" }, "done");
  (await a.sent()).response.resolve({ success: true });
  await single;
  const pointer = a.undoStore.get();
  const targets = [1, 2, 3].map((n) => ({
    id: `r${n}`,
    name: `LAN-${n}`,
    status: "in_progress" as const,
    requester: null,
  }));
  const bulk = a.moves.moveMany(targets, "done", { isGuest: false, current: () => true });
  const forward = await a.sent(1);
  expect(forward.name).toBe("markDoneMany");
  forward.response.resolve({ moved: ["r1", "r2"], failed: [{ id: "r3", error: "Already Done." }] });
  await bulk;
  expect(a.undoStore.get()).toBe(pointer);
  expect(a.isItLive).toHaveBeenCalledTimes(1);
  const toast = a.stack.toasts.find((item) => item.title === "2 Requests marked Done")!;
  expect(toast).toBeDefined();
  const undo = toast.action!.onClick;
  undo(toast.id);
  undo(toast.id);
  expect(a.stack.toasts.find((item) => item.id === toast.id)?.title).toBe("Undoing");
  (await a.sent(2)).response.resolve({ success: true });
  (await a.sent(3)).response.resolve({ error: "A Release has already been recorded." });
  await vi.waitFor(() =>
    expect(a.stack.toasts.find((item) => item.id === toast.id)?.title).toBe("1 of 2 couldn’t be undone"),
  );
  expect(a.stack.toasts.find((item) => item.id === toast.id)?.description).toContain(
    "LAN-2: A Release has already been recorded.",
  );
  expect(a.shown("r1", "done").status).toBe("in_progress");
  expect(a.shown("r2", "done").status).toBe("done");
  expect(a.refresh).toHaveBeenCalledTimes(2); // one partial forward refresh, one partial Undo refresh
  undo(toast.id);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(a.calls.slice(2).map((call) => call.args)).toEqual([
    ["r1", { orgId: "org1" }],
    ["r2", { orgId: "org1" }],
  ]);
  expect(a.undoStore.get()).toBe(pointer);
});

it("sets a Request without its PRD aside before Pick up anyway?, in the same words for everyone (#534)", async () => {
  const a = app();
  const targets = [
    { ...request, status: "open" as const, requester: null },
    {
      ...request,
      id: "r2",
      name: "LAN-2",
      status: "open" as const,
      pickupBlockedReason: PRD_REQUIRED,
      requester: "Ana",
    },
  ];
  const move = a.moves.moveMany(targets, "pick-up", { isGuest: false, current: () => true });
  expect(a.asked()?.requests.map((item) => item.name)).toEqual(["LAN-1"]);
  a.confirmation.settle(true);
  const call = await a.sent();
  expect(call.args).toEqual([["r1"], { orgId: "org1" }]);
  call.response.resolve({ moved: ["r1"], failed: [] });
  expect(await move).toMatchObject({
    moved: ["r1"],
    failed: [{ id: "r2", error: "LAN-2: This Request requires a PRD or brief." }],
    notReadyOnly: true,
  });
});

it("all-unready bulk pickup explains what to complete without confirmation or optimistic changes", async () => {
  const a = app();
  const result = await a.moves.moveMany(
    [
      {
        ...request,
        status: "open",
        requester: null,
        pickupBlockedReason: { code: "plan" as const, reason: "Add a current value." },
      },
    ],
    "pick-up",
    { isGuest: false, current: () => true },
  );
  expect(result).toEqual({
    status: "success",
    moved: [],
    failed: [{ id: "r1", error: "LAN-1: Add a current value." }],
    notReadyOnly: true,
    detached: false,
  });
  expect(a.asked()).toBeNull();
  expect(a.calls).toEqual([]);
  expect(a.shown().status).toBe("open");
});

it.each(["navigation", "selection", "cancel"] as const)(
  "bulk confirmation abandoned by %s sends no batch, even after returning to the same scope",
  async (reason) => {
    const a = app();
    let selection = Symbol();
    const original = selection;
    const move = a.moves.moveMany([{ ...request, status: "open", requester: null }], "pick-up", {
      isGuest: false,
      current: () => selection === original,
    });
    if (reason === "navigation") {
      a.navigation.selectList({ project: "other" });
      a.navigation.selectList({ project: "all" });
    }
    if (reason === "selection") {
      selection = Symbol();
      selection = Symbol();
    }
    a.confirmation.settle(reason !== "cancel");
    expect(await move).toEqual({ status: "cancelled" });
    expect(a.calls).toEqual([]);
    expect(a.shown().status).toBe("open");
    // Releasing the abandoned operation does not leave the same Request permanently busy.
    const retry = a
      .bind()
      .moveMany([{ ...request, status: "open", requester: null }], "pick-up", { isGuest: false, current: () => true });
    a.confirmation.settle(true);
    (await a.sent()).response.resolve({ moved: ["r1"] });
    expect(await retry).toMatchObject({ status: "success", moved: ["r1"] });
  },
);

it("a second bulk invocation cannot supersede the confirmation already owned by those Requests", async () => {
  const a = app();
  const targets = [{ ...request, status: "open" as const, requester: null }];
  const first = a.moves.moveMany(targets, "pick-up", { isGuest: false, current: () => true });
  expect(await a.bind().moveMany(targets, "pick-up", { isGuest: false, current: () => true })).toEqual({
    status: "busy",
  });
  a.confirmation.settle(true);
  (await a.sent()).response.resolve({ moved: ["r1"] });
  expect(await first).toMatchObject({ status: "success", moved: ["r1"] });
});

it.each([false, true])(
  "a submitted batch settles after navigation with no old summary (failed: %s)",
  async (failed) => {
    const a = app();
    const move = a.moves.moveMany([{ ...request, status: "in_progress", requester: null }], "done", {
      isGuest: false,
      current: () => true,
    });
    const call = await a.sent();
    a.navigation.selectList({ project: "other" });
    a.navigation.selectList({ project: "all" });
    call.response.resolve(failed ? { error: "Not allowed." } : { moved: ["r1"] });
    expect(await move).toMatchObject({ status: failed ? "error" : "success", detached: true });
    expect(a.shown("r1", "in_progress").status).toBe(failed ? "in_progress" : "done");
    expect(a.refresh).toHaveBeenCalledTimes(failed ? 1 : 0);
    expect(a.stack.toasts).toEqual([]);
    expect(a.isItLive).not.toHaveBeenCalled();
  },
);

it("an uncertain batch failure retains attempted IDs without inventing per-Request refusal reasons", async () => {
  const a = app();
  const move = a.moves.moveMany([{ ...request, status: "in_progress", requester: null }], "done", {
    isGuest: false,
    current: () => true,
  });
  (await a.sent()).response.reject(new Error("lost response"));
  expect(await move).toEqual({
    status: "error",
    thrown: true,
    error: "Check your connection and try again.",
    failed: [{ id: "r1", error: "" }],
    notReadyOnly: false,
    detached: false,
  });
  expect(a.refresh).toHaveBeenCalledTimes(1);
  expect(a.shown("r1", "in_progress").status).toBe("in_progress");
});

it("latest reviewer state wins and a native modified link does not cancel pickup", async () => {
  const a = app();
  a.confirmation.report("r1", { concerns: [{ name: "Ana", reason: "Please check the copy." }], unanswered: 0 });
  const move = a.moves.move({ id: "r1", name: "LAN-1", reviewState: null }, "pick-up");
  expect(a.asked()?.requests[0].concerns).toEqual([{ name: "Ana", reason: "Please check the copy." }]);
  expect(
    a.navigation.followLink(
      {
        defaultPrevented: false,
        button: 0,
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        currentTarget: {},
        preventDefault: vi.fn(),
      },
      "/requests/other",
    ),
  ).toBe(false);
  a.confirmation.settle(true);
  (await a.sent()).response.resolve({ success: true });
  expect(await move).toMatchObject({ status: "success" });
});

it("detail's pending acknowledgement begins only after the shared confirmation accepts a current invocation", async () => {
  const a = app();
  const onStart = vi.fn();
  const first = a.moves.move(request, "pick-up", { onStart });
  expect(onStart).not.toHaveBeenCalled();
  a.navigation.selectList({ project: "other" });
  a.confirmation.settle(true);
  expect(await first).toEqual({ status: "cancelled" });
  expect(onStart).not.toHaveBeenCalled();
  const second = a.moves.move(request, "pick-up", { onStart });
  a.confirmation.settle(true);
  (await a.sent()).response.resolve({ success: true });
  await second;
  expect(onStart).toHaveBeenCalledTimes(1);
});

it("bulk Undo skipped behind a failed Release ends once and refreshes without sending a reversal", async () => {
  const a = app();
  const forward = a.moves.moveMany([{ ...request, status: "in_progress", requester: null }], "done", {
    isGuest: false,
    current: () => true,
  });
  (await a.sent()).response.resolve({ moved: ["r1"] });
  await forward;
  const release = pending<ActionResult>();
  const saving = a.release("r1", () => release.promise);
  const toast = a.stack.toasts[0];
  const undo = toast.action!.onClick;
  undo(toast.id);
  release.resolve({ error: "Release failed." });
  await saving;
  await vi.waitFor(() => expect(a.stack.toasts[0].title).toBe("1 of 1 couldn’t be undone"));
  expect(a.stack.toasts[0].description).toContain("An earlier change failed.");
  expect(a.stack.toasts[0].action).toBeUndefined();
  expect(a.refresh).toHaveBeenCalledTimes(1);
  undo(toast.id);
  expect(a.calls).toHaveLength(1);
});

// #397: the batch is sent once; the ended session is said and every row goes back.
it("a bulk move whose session ended is sent once, rolls back and says to sign in again", async () => {
  const a = app();
  const move = a.moves.moveMany([{ ...request, status: "in_progress", requester: null }], "done", {
    isGuest: false,
    current: () => true,
  });
  const call = await a.sent();
  expect(a.shown("r1", "in_progress").status).toBe("done");
  const ended = { error: "Your session ended. Sign in again to continue.", sessionExpired: true };
  call.response.resolve(ended);
  expect(await move).toMatchObject({ status: "error", error: "Your session ended. Sign in again to continue." });
  expect(a.calls).toHaveLength(1);
  expect(a.shown("r1", "in_progress").status).toBe("in_progress");
});

it.each(["pick-up", "done"] as const)(
  "opening a personal saved view invalidates the pending %s invocation",
  async (kind) => {
    const a = app();
    const move = a.moves.move(request, kind);
    const call = kind === "done" ? await a.sent() : null;
    a.navigation.selectList({ status: "done", project: "none", savedView: "my-view" });
    if (call) call.response.resolve({ success: true });
    else a.confirmation.settle(true);
    expect(await move).toMatchObject({ status: kind === "done" ? "success" : "cancelled" });
    expect(a.calls).toHaveLength(kind === "done" ? 1 : 0);
    expect(a.isItLive).not.toHaveBeenCalled();
    expect(a.shown("r1", "in_progress").status).toBe(kind === "done" ? "done" : "in_progress");
  },
);

it.each([{ isGuest: true }, { isGuest: false, readOnly: true }])(
  "offers no bulk move or confirmation for %j",
  async (viewer) => {
    const a = app();
    const result = await a.moves.moveMany([{ ...request, status: "open", requester: null }], "pick-up", {
      ...viewer,
      current: () => true,
    });
    expect(result).toMatchObject({ status: "success", moved: [], failed: [{ id: "r1" }] });
    expect(a.asked()).toBeNull();
    expect(a.calls).toEqual([]);
    expect(a.shown().status).toBe("open");
  },
);

// #278: the Done step's Reopen runs the same undo of Mark Done as the toast's Undo, and ends that Undo.
it("Reopen while the Done toast still offers Undo runs that same undo and takes the Undo away", async () => {
  const a = app();
  const move = a.moves.move(request, "done");
  (await a.sent()).response.resolve({ success: true });
  await move;
  expect(a.undoStore.get()?.requestId).toBe("r1");
  const reopened = a.moves.reopen(request);
  const reverse = await a.sent(1);
  expect(reverse.name).toBe("undoMarkDone");
  expect(a.undoStore.get()).toBeNull();
  expect(a.stack.toasts).toHaveLength(1);
  expect(a.stack.toasts[0]).toMatchObject({ title: "Reopening", action: undefined });
  reverse.response.resolve({ success: true });
  await reopened;
  expect(a.stack.toasts[0]).toMatchObject({
    type: "success",
    title: "Back to In progress",
    description: "LAN-1 is In progress again.",
  });
  expect(a.shown("r1", "done").status).toBe("in_progress");
});

it("Reopen after the Done toast has gone says so in its own message, and a refusal says why", async () => {
  const a = app();
  const reopened = a.moves.reopen(request);
  expect(a.stack.toasts[0]).toMatchObject({
    type: "loading",
    title: "Reopening",
    description: "LAN-1 is moving back to In progress.",
  });
  (await a.sent()).response.resolve({
    error: "Undo is only offered right after a Request is marked Done. Further work needs a new Request.",
  });
  await reopened;
  expect(a.stack.toasts).toHaveLength(1);
  expect(a.stack.toasts[0]).toMatchObject({
    type: "error",
    title: "Couldn’t reopen",
    description: "Undo is only offered right after a Request is marked Done. Further work needs a new Request.",
  });
  expect(a.shown("r1", "done").status).toBe("done");
});

// #309: a Request whose Goal is No measurable impact has no release to record, so Mark Done doesn't ask "Is it live?"
// and its Marked Done toast keeps Undo.
it("Mark Done on a Request with no measurable impact skips Is it live? and keeps the toast's Undo", async () => {
  const a = app();
  const done = a.moves.move({ id: "op", name: "LAN-4" }, "done");
  (await a.sent()).response.resolve({ success: true, noMeasurableImpact: true });
  expect(await done).toMatchObject({ status: "success" });
  expect(a.isItLive).not.toHaveBeenCalled();
  expect(a.stack.toasts.at(-1)).toMatchObject({ title: "Marked Done", action: { label: "Undo" } });
  expect(a.undoStore.get()?.requestId).toBe("op");

  const measured = a.moves.move({ id: "m", name: "LAN-5" }, "done");
  (await a.sent(1)).response.resolve({ success: true });
  await measured;
  expect(a.isItLive).toHaveBeenCalledTimes(1);
});
