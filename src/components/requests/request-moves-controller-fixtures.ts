import { expect, vi } from "vitest";
import { toastStack } from "@/test/toast-stack";
import { requestNavigation } from "@/test/request-navigation";
import type { PickupConfirmation } from "@/lib/request-reviewer-rules";
import { createRequestMoves, type RequestMoveActions } from "./request-moves-controller";
import { createPendingMutationsStore } from "./pending-mutations-provider-store";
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

export { app, pending, request };
