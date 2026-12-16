import { expect, it, vi } from "vitest";
import { app, request } from "./request-moves-controller-fixtures";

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

// #636: on the Requests list focus drives the preview, and a move keeps focus on its row (afterMove), so the preview
// follows the moved Request. That is the move's own doing, not the person going somewhere else: it keeps the toasts.
it("a move's own focus on its row, which the list's preview follows, keeps a pickup failure's toast", async () => {
  const a = app();
  a.navigation.previewChanged("r2");
  a.afterMove.mockImplementation((id: string) => {
    a.navigation.previewFollows(id);
    a.navigation.previewChanged(id);
  });
  const move = a.moves.move({ id: "r1", name: "LAN-1" }, "pick-up");
  (await a.sent()).response.reject(new Error("offline"));
  expect(await move).toMatchObject({ status: "error", thrown: true });
  expect(a.stack.toasts[0]).toMatchObject({ action: expect.objectContaining({ label: "Try again" }) });
  // The person moving the preview on afterwards still counts as going elsewhere.
  const later = a.moves.move({ id: "r1", name: "LAN-1" }, "pick-up");
  const call = await a.sent(1);
  a.navigation.previewChanged("r2");
  call.response.reject(new Error("offline"));
  await later;
  expect(a.stack.toasts).toHaveLength(1);
});

it("a move from a row's menu isn't cancelled when the menu hands focus back to that row and the preview follows", async () => {
  const a = app();
  a.navigation.previewChanged("r2");
  // The list says so before the move starts (request-row-actions.tsx): the row's menu acts on that row.
  a.navigation.previewFollows("r1");
  const move = a.moves.move(request, "pick-up");
  a.navigation.previewChanged("r1");
  a.confirmation.settle(true);
  (await a.sent()).response.resolve({ success: true });
  expect(await move).toMatchObject({ status: "success" });
});
