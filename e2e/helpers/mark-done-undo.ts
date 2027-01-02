import { expect, type APIResponse, type Page, type Request, type Route } from "@playwright/test";
import { commandPalette, paletteOption } from "./command-palette";
import { isItLivePrompt } from "./journey";
import { assertE2ETarget } from "./safety";
import { compiledUndoAction, flightResultShape } from "./server-action-identity";

export type UndoRequest = { id: string; code: string; title: string };
export type UndoMove = "pick-up" | "done" | "undo" | "release";
export type UndoRecorder = {
  intent: (request: UndoRequest, move: UndoMove) => Promise<string>;
  result: (
    operation: string,
    result: {
      outcome: "success" | "refused" | "aborted-before-dispatch" | "skipped-before-dispatch";
      response?: Record<string, unknown>;
    },
  ) => Promise<void>;
  delivered?: (operation: string) => Promise<void>;
  transport?: (
    operation: string,
    metadata: {
      stage: "intercepted" | "response";
      actionId: string;
      exportedName: string;
      filename: string;
      manifestSha256: string;
      method: string;
      status?: number;
      resultShape?: ReturnType<typeof flightResultShape>;
    },
  ) => Promise<void>;
};
export const undoSurfaces = [
  { width: 1440, colorScheme: "light", reducedMotion: "no-preference", ending: "expiry" },
  { width: 1440, colorScheme: "dark", reducedMotion: "reduce", ending: "escape" },
  { width: 390, colorScheme: "light", reducedMotion: "no-preference", ending: "swipe" },
  { width: 390, colorScheme: "dark", reducedMotion: "reduce", ending: "dismiss" },
] as const;
export type Capture = (name: string, receipt?: unknown) => Promise<void>;
export const toastRegion = (page: Page) => page.getByRole("region", { name: /^Messages/ });
export const doneToast = (page: Page, request: UndoRequest) =>
  toastRegion(page)
    .locator("li")
    .filter({ hasText: `${request.code} is now Done.` });

function argsFor(request: Request, orgId: string, requestId: string, release = false) {
  if (request.method() !== "POST" || !request.headers()["next-action"]) return false;
  try {
    const args = JSON.parse(request.postData() ?? "null");
    return (
      Array.isArray(args) &&
      args.length === 2 &&
      (release
        ? args[0]?.orgId === orgId && args[0]?.requestId === requestId && args[1]?.kind === "release"
        : args[0] === requestId && args[1]?.orgId === orgId)
    );
  } catch {
    return false;
  }
}
function actionResult(body: string): Record<string, unknown> {
  for (const line of body.split("\n")) {
    const match = /^[\da-f]+:(.+)$/.exec(line);
    if (!match) continue;
    try {
      const value = JSON.parse(match[1]);
      if (value?.success === true || typeof value?.error === "string") return value;
    } catch {
      /* Non-JSON Flight line. */
    }
  }
  throw new Error("Actual move response could not be reconciled. Stop before any retry.");
}

async function within<T>(ms: number, promise: Promise<T>, message: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Records real action results before delivering them, leaving all app/server behavior intact. */
export async function undoDriver(
  page: Page,
  orgId: string,
  request: UndoRequest,
  recorder: UndoRecorder,
  navigate = () => page.goto(new URL(`/requests/${request.id}`, assertE2ETarget().baseURL).href).then(() => undefined),
) {
  await navigate();
  // A navigation by link returns before the page changes: until this Request's page is in, `#request-title` is the
  // previous one's, and pickUp() below found no Pick up on it and skipped the pick up.
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${request.id}`);
  await expect(page.locator("#request-title")).toHaveText(request.title);
  const matches = (candidate: Request, move: UndoMove, id: string) =>
    candidate.headers()["next-action"] === id && argsFor(candidate, orgId, request.id, move === "release");

  async function begin(
    move: UndoMove,
    trigger: () => Promise<void>,
    mode: "normal" | "hold" | "abort" | "hold-abort" = "normal",
  ) {
    const identity = await compiledUndoAction(move);
    const operation = await recorder.intent(request, move);
    const received = Promise.withResolvers<Record<string, unknown>>();
    const finished = Promise.withResolvers<void>();
    const delivery = Promise.withResolvers<void>();
    let claimed = false,
      count = 0;
    const pattern = `${new URL(page.url()).origin}/**`;
    const handler = async (route: Route) => {
      if (!matches(route.request(), move, identity.id)) return route.fallback();
      count++;
      if (claimed) return route.fallback();
      claimed = true;
      try {
        const metadata = {
          actionId: identity.id,
          exportedName: identity.exportedName,
          filename: identity.filename,
          manifestSha256: identity.manifestSha256,
          method: route.request().method(),
        };
        await recorder.transport?.(operation, { stage: "intercepted", ...metadata });
        if (mode === "abort" || mode === "hold-abort") {
          if (mode === "hold-abort") await delivery.promise;
          await route.abort("failed");
          await recorder.result(operation, { outcome: "aborted-before-dispatch" });
          received.resolve({ abortedBeforeDispatch: true });
        } else {
          const response: APIResponse = await route.fetch({ maxRetries: 0 });
          const body = await response.text();
          await recorder.transport?.(operation, {
            stage: "response",
            ...metadata,
            status: response.status(),
            resultShape: flightResultShape(body),
          });
          const result = actionResult(body);
          await recorder.result(operation, {
            outcome: result.success === true ? "success" : "refused",
            response: result,
          });
          received.resolve(result);
          if (mode === "hold") await delivery.promise;
          await route.fulfill({ response });
          await recorder.delivered?.(operation);
        }
        finished.resolve();
      } catch (error) {
        received.reject(error);
        finished.reject(error);
      }
    };
    await page.route(pattern, handler);
    await trigger();
    return {
      operation,
      intercepted: () => expect.poll(() => claimed).toBe(true),
      // A press that sent nothing fails here by name, rather than at the test's own limit.
      received: () => within(30_000, received.promise, `No ${move} for ${request.code} answered.`),
      async finish() {
        delivery.resolve();
        // Its route stays, passing everything on: taking a route off can lose a request the page sends that moment (helpers/action-response.ts).
        await finished.promise;
        expect(count).toBe(1);
      },
    };
  }
  async function move(kind: UndoMove, trigger: () => Promise<void>, abort = false) {
    const action = await begin(kind, trigger, abort ? "abort" : "normal");
    const result = await action.received();
    await action.finish();
    if (!abort) expect(result.success).toBe(true);
  }
  async function pickUp() {
    const pickup = page.getByRole("button", { name: "Pick up", exact: true });
    if (await pickup.isVisible()) await move("pick-up", () => pickup.press("Enter"));
    await expect(
      page
        .locator('[data-slot="request-lifecycle-actions"]:visible')
        .getByRole("button", { name: "Mark Done", exact: true }),
    ).toBeVisible();
  }
  async function skippedUndo(trigger: () => Promise<void>, settleEarlier: () => Promise<void>) {
    const identity = await compiledUndoAction("undo");
    const operation = await recorder.intent(request, "undo");
    let outgoingUndo = 0;
    const observe = (candidate: Request) => {
      if (matches(candidate, "undo", identity.id)) outgoingUndo++;
    };
    page.on("request", observe);
    try {
      await trigger();
      await expect(toastRegion(page)).toContainText("Undoing");
      await settleEarlier();
      await expect(toastRegion(page)).toContainText("Couldn’t undo");
      await expect(toastRegion(page)).toContainText("An earlier change failed. Check this Request and try again.");
      expect(outgoingUndo).toBe(0);
      await recorder.result(operation, {
        outcome: "skipped-before-dispatch",
        response: {
          publicFeedback: "Couldn’t undo",
          detail: "An earlier change failed. Check this Request and try again.",
          observedUndoRequests: outgoingUndo,
        },
      });
    } finally {
      page.off("request", observe);
    }
  }
  return { page, request, begin, move, pickUp, skippedUndo };
}
export type UndoDriver = Awaited<ReturnType<typeof undoDriver>>;

export async function expectPaletteUndo(page: Page, present: boolean, key = "Control+k") {
  await page.locator("#lane-main").focus();
  await page.keyboard.press(key);
  await expect(commandPalette(page)).toBeVisible();
  await expect(paletteOption(page, "Undo Mark Done")).toHaveCount(present ? 1 : 0);
  await page.keyboard.press("Escape");
  await expect(commandPalette(page)).toBeHidden();
}
export async function markDone(driver: UndoDriver, answer = true) {
  const { page, request } = driver;
  await driver.move("done", () =>
    page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true })
      .press("Enter"),
  );
  await expect(isItLivePrompt(page)).toBeVisible();
  if (answer) {
    await isItLivePrompt(page).getByRole("button", { name: "Not yet", exact: true }).press("Enter");
    await expect(isItLivePrompt(page)).toBeHidden();
    await expect(doneToast(page, request).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  }
}
