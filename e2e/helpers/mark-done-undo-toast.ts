import { expect, type Page } from "@playwright/test";
import { runPaletteCommand } from "./command-palette";
import { isItLivePrompt } from "./journey";
import {
  doneToast,
  expectPaletteUndo,
  markDone,
  toastRegion,
  undoDriver,
  type Capture,
  type UndoDriver,
  type UndoRecorder,
  type UndoRequest,
  type undoSurfaces,
} from "./mark-done-undo";
import { pauseInNativeBackground, showOnScreen } from "./native-visibility";

/** Restore the real same-operation toast while its actual exit is in flight. */
export async function restoreDoneDuringExit(page: Page, request: UndoRequest, capture: Capture) {
  const prompt = isItLivePrompt(page);
  await expect(prompt).toBeVisible();
  const item = await doneToast(page, request).elementHandle();
  expect(item).not.toBeNull();
  const answer = prompt.getByRole("button", { name: "Not yet", exact: true });
  await answer.focus();
  const activation = await item!.evaluateHandle((node) => {
    const state: { value: null | { at: number; trusted: boolean; connected: boolean; inert: boolean } } = {
      value: null,
    };
    const observe = (event: MouseEvent) => {
      const button = event.composedPath().find((target) => target instanceof HTMLButtonElement);
      if (!(button instanceof HTMLButtonElement) || button.textContent?.trim() !== "Not yet") return;
      state.value = {
        at: performance.now(),
        trusted: event.isTrusted,
        connected: node.isConnected,
        inert: node.hasAttribute("inert"),
      };
    };
    document.addEventListener("click", observe, true);
    return { state, dispose: () => document.removeEventListener("click", observe, true) };
  });
  try {
    const exit = await item!.evaluate(
      (node) =>
        new Promise<{ at: number; inert: boolean }>((resolve, reject) => {
          // Observe the public inert transition rather than polling past the short exit.
          const finish = () => {
            if (!node.hasAttribute("inert")) return;
            observer.disconnect();
            clearTimeout(timeout);
            resolve({ at: performance.now(), inert: true });
          };
          const observer = new MutationObserver(finish);
          const timeout = setTimeout(() => {
            observer.disconnect();
            reject(new Error("The actual Done toast did not enter its exit interval."));
          }, 15_000);
          observer.observe(node, { attributes: true, attributeFilter: ["inert"] });
          finish();
        }),
    );
    await answer.press("Enter");
    await expect(prompt).toBeHidden();
    const activated = await activation.evaluate(({ state }) => state.value);
    await capture("same-done-toast-exit-activation", { exit, activated });
    expect(activated).toMatchObject({ trusted: true, connected: true, inert: true });
    await expect(doneToast(page, request)).toHaveCount(1);
    await expect(doneToast(page, request)).not.toHaveAttribute("inert", "");
    const undo = doneToast(page, request).getByRole("button", { name: "Undo", exact: true });
    await expect(undo).toBeVisible();
    await undo.focus();
    await expect(undo).toBeFocused();
    await capture("same-done-toast-restored-during-exit", {
      exit,
      sameElement: await item!.evaluate((node) => node.isConnected),
    });
  } finally {
    await activation.evaluate(({ dispose }) => dispose());
    await activation.dispose();
  }
}

export async function undoFromToast(driver: UndoDriver, capture: Capture) {
  const { page, request } = driver;
  const item = await doneToast(page, request).elementHandle();
  expect(item).not.toBeNull();
  const action = await driver.begin(
    "undo",
    () => doneToast(page, request).getByRole("button", { name: "Undo", exact: true }).press("Enter"),
    "hold",
  );
  expect((await action.received()).success).toBe(true);
  await expect
    .poll(() => item!.evaluate((node) => node.isConnected && node.textContent?.includes("Undoing")))
    .toBe(true);
  await expectPaletteUndo(page, false);
  await capture("same-toast-undo-loading");
  await action.finish();
  await expect
    .poll(() => item!.evaluate((node) => node.isConnected && node.textContent?.includes("Back to In progress")))
    .toBe(true);
  await expect(
    page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeVisible();
  await capture("same-toast-undo-success");
}
export async function undoFromPalette(driver: UndoDriver) {
  await driver.move("undo", () => runPaletteCommand(driver.page, "Undo Mark Done", undefined, "Meta+k"));
  await expect(toastRegion(driver.page)).toContainText("Back to In progress");
  await expect(
    driver.page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeVisible();
  await expectPaletteUndo(driver.page, false);
}

export async function verifyEarlyUndo(driver: UndoDriver, capture: Capture) {
  const { page, request } = driver;
  const done = await driver.begin(
    "done",
    () =>
      page
        .locator('[data-slot="request-lifecycle-actions"]:visible')
        .getByRole("button", { name: "Mark Done", exact: true })
        .press("Enter"),
    "hold",
  );
  expect((await done.received()).success).toBe(true);
  await expect(doneToast(page, request).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  const undo = await driver.begin("undo", () =>
    doneToast(page, request).getByRole("button", { name: "Undo", exact: true }).press("Enter"),
  );
  await expect(toastRegion(page)).toContainText("Undoing");
  await done.finish();
  expect((await undo.received()).success).toBe(true);
  await undo.finish();
  await expect(
    page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeVisible();
  await expect(isItLivePrompt(page)).toHaveCount(0);
  await expectPaletteUndo(page, false);
  await capture("early-undo-no-late-prompt");
}

export async function verifyPause(driver: UndoDriver, kind: "hover" | "focus" | "touch" | "hidden", capture: Capture) {
  const { page, request } = driver;
  if (kind === "hidden") await showOnScreen(page);
  await markDone(driver);
  const stack = toastRegion(page).locator("ol");
  const startedAt = Date.now();
  let native: unknown;
  if (kind === "hidden") {
    await page.mouse.move(0, 0);
    await page.locator("#lane-main").focus();
    await expect(stack).toHaveAttribute("data-expanded", "false");
    await expect
      .poll(() => toastRegion(page).evaluate((region) => region.contains(document.activeElement)))
      .toBe(false);
    native = await pauseInNativeBackground(page, 11_000);
  } else {
    if (kind === "hover") await doneToast(page, request).hover();
    if (kind === "focus") {
      await page.mouse.move(0, 0);
      await page.keyboard.press("Alt+t");
    }
    if (kind === "touch") {
      await doneToast(page, request).click({ trial: true, position: { x: 30, y: 25 } });
      const rect = await doneToast(page, request).boundingBox();
      expect(rect).not.toBeNull();
      await page.touchscreen.tap(rect!.x + 30, rect!.y + 25);
    }
    await expect(stack).toHaveAttribute("data-expanded", "true");
    await page.waitForTimeout(11_000); // Real elapsed interval exceeds the unpaused ten-second lifetime.
  }
  await expect(doneToast(page, request).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await capture(`${kind}-pause-real-clock`, { elapsedMs: Date.now() - startedAt, native });
  if (kind === "touch") await page.touchscreen.tap(10, 10);
  await page.mouse.move(0, 0);
  await page.locator("#lane-main").focus();
  await expectPaletteUndo(page, true);
  await undoFromPalette(driver);
}

export async function verifyEnding(
  driver: UndoDriver,
  ending: (typeof undoSurfaces)[number]["ending"],
  capture: Capture,
) {
  const { page, request } = driver;
  await markDone(driver);
  await expectPaletteUndo(page, true);
  const toast = doneToast(page, request);
  if (ending === "dismiss")
    await toast.getByRole("button", { name: "Dismiss notification", exact: true }).press("Enter");
  if (ending === "escape") {
    await toast.getByRole("button", { name: "Undo", exact: true }).focus();
    await page.keyboard.press("Escape");
  }
  if (ending === "swipe") {
    await toast.click({ trial: true, position: { x: 20, y: 25 } });
    const rect = await toast.boundingBox();
    expect(rect).not.toBeNull();
    const session = await page.context().newCDPSession(page);
    const x = rect!.x + 20,
      y = rect!.y + 25;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const distance of [12, 40, 90, 150, 220])
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + distance, y }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
  }
  const startedAt = Date.now();
  if (ending === "expiry") {
    await page.mouse.move(0, 0);
    await page.locator("#lane-main").focus();
  }
  await expect(toast).toHaveCount(0, { timeout: ending === "expiry" ? 15_000 : 3_000 });
  await expectPaletteUndo(page, false);
  await capture(`${ending}-ends-palette-undo`, { elapsedMs: Date.now() - startedAt });
}

export async function verifyDoneFailure(driver: UndoDriver, capture: Capture) {
  await driver.move(
    "done",
    () =>
      driver.page
        .locator('[data-slot="request-lifecycle-actions"]:visible')
        .getByRole("button", { name: "Mark Done", exact: true })
        .press("Enter"),
    true,
  );
  await expect(toastRegion(driver.page)).toContainText("Couldn’t save");
  await expect(
    driver.page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeVisible();
  await expect(isItLivePrompt(driver.page)).toHaveCount(0);
  await expectPaletteUndo(driver.page, false);
  await capture("done-transport-failure-no-undo");
}
export async function verifyUndoFailure(driver: UndoDriver, capture: Capture) {
  await markDone(driver);
  const item = await doneToast(driver.page, driver.request).elementHandle();
  expect(item).not.toBeNull();
  await driver.move(
    "undo",
    () => doneToast(driver.page, driver.request).getByRole("button", { name: "Undo", exact: true }).press("Enter"),
    true,
  );
  await expect
    .poll(() => item!.evaluate((node) => node.isConnected && node.textContent?.includes("Couldn’t undo")))
    .toBe(true);
  await expect(toastRegion(driver.page).getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await expectPaletteUndo(driver.page, false);
  await expect(isItLivePrompt(driver.page)).toHaveCount(0);
  await capture("same-toast-undo-failure-no-reoffer");
}

export async function verifyLatestPair(
  first: UndoDriver,
  orgId: string,
  secondRequest: UndoRequest,
  recorder: UndoRecorder,
  capture: Capture,
) {
  const page = first.page;
  await markDone(first);
  // Keep the real stack hovered while keyboard navigation changes Requests; no synthetic pause.
  await doneToast(page, first.request).hover();
  const second = await undoDriver(page, orgId, secondRequest, recorder, async () => {
    await page.getByRole("link", { name: "All Requests", exact: true }).press("Enter");
    await page.locator(`a[href^="/requests/${secondRequest.id}"]`).first().press("Enter");
  });
  await second.pickUp();
  await markDone(second);
  await expect(doneToast(page, first.request).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(doneToast(page, secondRequest).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await first.move("undo", () =>
    doneToast(page, first.request).getByRole("button", { name: "Undo", exact: true }).press("Enter"),
  );
  await expect(doneToast(page, secondRequest).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expectPaletteUndo(page, true);
  await capture("older-toast-undo-preserves-newer-palette");
  await undoFromPalette(second);
  await page.mouse.move(0, 0);
  return second;
}
