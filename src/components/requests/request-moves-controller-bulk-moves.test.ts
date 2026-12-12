import { expect, it, vi } from "vitest";
import { PRD_REQUIRED } from "@/lib/request-prd";
import type { ActionResult } from "./use-optimistic-action";
import { app, pending, request } from "./request-moves-controller-fixtures";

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
      { id: "r2", error: "LAN-2: Ana needs to finish the goal before pickup." },
    ],
    notReadyOnly: false,
    detached: false,
  });
  expect(a.shown("r1").status).toBe("in_progress");
  expect(a.shown("r3").status).toBe("open");
  expect(a.calls).toHaveLength(1);
  expect(a.refresh).toHaveBeenCalledTimes(1);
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

it("sets a Request without its PRD aside before Pick up anyway?, naming who adds it (#534, #591)", async () => {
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
    failed: [{ id: "r2", error: "LAN-2: Ana needs to add a PRD or brief before pickup." }],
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
