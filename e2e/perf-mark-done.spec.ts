import { expect, test, type Page, type Request } from "./helpers/test";
import { answerIsItLive } from "./helpers/journey";

import {
  BASE_URL,
  BUDGET,
  installObservers,
  MUTATE,
  openList,
  openRequestPage,
  p75,
  PAGE_DETAIL,
  type PerfWindow,
  report,
  RUNS,
  statusItem,
  STORAGE_STATE,
  TOLERANCE,
} from "./perf-fixtures";

test.skip(!BASE_URL, "Set LANE_PERF_BASE_URL to run the performance spec against a running app.");
test.skip(!STORAGE_STATE, "Set LANE_PERF_STORAGE_STATE to a saved, signed-in member session.");
test.describe.configure({ mode: "serial" });
test.use({ storageState: STORAGE_STATE });

/** Resolves after `count` animation frames have been painted. */
const nextFrames = (page: Page, count: number) =>
  page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        const step = (left: number) => (left ? requestAnimationFrame(() => step(left - 1)) : resolve());
        step(frames);
      }),
    count,
  );

/**
 * A Request marked Done regroups into its new group, which shows its first 25 (A212): in a long Done group the row
 * could land past them, leave the view ("… left this view"), and no frame would show it Done. Shows every loaded row
 * with each group's Show more, and fails naming the setup if the list keeps offering more.
 */
async function showWholeList(page: Page) {
  const more = page.locator("[data-request-grid]").getByRole("button", { name: "Show more", exact: true });
  for (let presses = 0; presses < 8 && (await more.count()); presses++) await more.first().click();
  await expect(more, "The measuring workspace has more Requests than eight Show mores bring in").toHaveCount(0);
}

/** Action requests (server actions) the page has sent and not yet seen answered. */
function inFlightActions(page: Page) {
  const pending = new Set<Request>();
  const isAction = (request: Request) => request.method() === "POST" && Boolean(request.headers()["next-action"]);
  page.on("request", (request) => {
    if (isAction(request)) pending.add(request);
  });
  page.on("requestfinished", (request) => {
    pending.delete(request);
  });
  page.on("requestfailed", (request) => {
    pending.delete(request);
  });
  return pending;
}

/**
 * Server actions run one at a time, so a Mark Done check's last Undo can still be waiting to be sent: let every one
 * reach the server before the page moves on or closes, or the workspace keeps a Request Done and the next run has one
 * In progress Request fewer.
 */
async function actionsSettled(page: Page, actions: Set<Request>) {
  await expect.poll(() => actions.size, { timeout: 15_000 }).toBe(0);
  await page.waitForTimeout(500); // the next queued action, if any, starts once the last one's answer is in
  await expect.poll(() => actions.size, { timeout: 15_000 }).toBe(0);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installObservers);
});

test("Mark Done shows on the row in the next frame and never reverts", async ({ page }) => {
  test.skip(!MUTATE, "Set LANE_PERF_MUTATE=1 to measure Mark Done; it changes a Request and then undoes it.");
  const actions = inFlightActions(page);
  await openList(page);
  await (await statusItem(page, "All")).click();
  await showWholeList(page);

  const timings: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const row = page.locator("[role=row][data-request-id]:has(button[data-status='in_progress'])").first();
    if (!(await row.count())) break;
    const id = await row.getAttribute("data-request-id");
    const glyph = page.locator(`[role=row][data-request-id="${id}"] button[data-status]`);
    // A scroll closes an open menu (by design). Playwright scrolls and clicks in one frame, and the late scroll
    // event would close the menu it opened, so the row is brought on screen first and left to settle.
    await glyph.scrollIntoViewIfNeeded();
    await nextFrames(page, 2);
    await glyph.click();
    // The status menu's choices are radio items (#700): the current status is the checked one.
    const item = page.getByRole("menuitemradio", { name: /mark done/i }).first();
    await expect(item).toBeVisible();

    // Records the time from the input to the first frame that shows Done, and
    // every status the row shows for three seconds after it (the no-revert gate).
    const watch = page.evaluate(
      (rowId) =>
        new Promise<{ onScreen: number; sequence: string[]; undoWithDone: boolean }>((resolve) => {
          const perf = (window as unknown as PerfWindow).__lanePerf;
          const sequence: string[] = [];
          let onScreen = NaN,
            scheduled = false,
            undoWithDone = false;
          const read = () =>
            document
              .querySelector(`[role=row][data-request-id="${rowId}"] button[data-status]`)
              ?.getAttribute("data-status") ?? "gone";
          const tick = () => {
            const status = read();
            if (sequence.at(-1) !== status) sequence.push(status);
            if (status === "done" && !scheduled) {
              scheduled = true;
              // Plan item 2.4: the Undo toast is already on screen in the frame that shows Done.
              requestAnimationFrame(() => {
                onScreen = performance.now() - perf.lastInput;
                undoWithDone = [...document.querySelectorAll("button")].some(
                  (button) => button.textContent === "Undo" && button.getClientRects().length > 0,
                );
              });
            }
          };
          const observer = new MutationObserver(tick);
          observer.observe(document.body, {
            attributes: true,
            childList: true,
            subtree: true,
            attributeFilter: ["data-status"],
          });
          tick();
          setTimeout(() => {
            observer.disconnect();
            resolve({ onScreen, sequence, undoWithDone });
          }, 3000);
        }),
      id,
    );
    // Alternate the pointer path with the keyboard path: the row, Shift+F10, Enter on the lead item.
    if (run % 2 === 0) await item.click();
    else {
      await page.keyboard.press("Escape");
      await page.locator(`[role=row][data-request-id="${id}"]`).focus();
      await page.keyboard.press("Shift+F10");
      // The row's own menu leads with its move, a plain item (the status menu's choices are checkbox items).
      await expect(page.getByRole("menuitem", { name: "Mark Done" }).first()).toBeFocused();
      await page.keyboard.press("Enter");
    }
    const { onScreen, sequence, undoWithDone } = await watch;
    timings.push(onScreen);
    expect(undoWithDone, "Undo must be on screen in the frame that shows Done").toBe(true);
    expect(
      sequence.filter((status) => status !== "gone"),
      "The row must go to Done once and stay there",
    ).toEqual(["in_progress", "done"]);

    // Put the Request back. #135: the confirmed Done asks "Is it live?" first; Not yet brings back the Undo.
    await answerIsItLive(page, "not yet");
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(glyph).toHaveAttribute("data-status", "in_progress", { timeout: 10_000 });
  }
  await actionsSettled(page, actions);
  test.skip(timings.length === 0, "No In progress Request to mark Done in this workspace.");
  report("Mark Done, input to on screen", timings, "ms", BUDGET.markDoneOnScreen.target);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.markDoneOnScreen.limit * TOLERANCE);
});

test("Mark Done on Request detail shows Done in the next frame with Undo, and never reverts", async ({ page }) => {
  test.skip(!MUTATE, "Set LANE_PERF_MUTATE=1 to measure Mark Done on detail; it changes a Request and then undoes it.");
  const actions = inFlightActions(page);
  const timings: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    await actionsSettled(page, actions);
    await openList(page);
    await (await statusItem(page, "All")).click();
    const row = page.locator("[role=row][data-request-id]:has(button[data-status='in_progress'])").first();
    if (!(await row.count())) break;
    await openRequestPage(page, row);
    const status = page.locator(`${PAGE_DETAIL} [data-detail-panel] [data-detail-status]`);
    await expect(status).toHaveAttribute("data-status", "in_progress", { timeout: 10_000 });
    const watch = page.evaluate(
      (selector) =>
        new Promise<{ onScreen: number; sequence: string[]; undoWithDone: boolean }>((resolve) => {
          const perf = (window as unknown as PerfWindow).__lanePerf;
          const sequence: string[] = [];
          let onScreen = NaN,
            scheduled = false,
            undoWithDone = false;
          const read = () =>
            document
              .querySelector(`${selector} [data-detail-panel] [data-detail-status]`)
              ?.getAttribute("data-status") ?? "gone";
          const tick = () => {
            const value = read();
            if (sequence.at(-1) !== value) sequence.push(value);
            if (value === "done" && !scheduled) {
              scheduled = true;
              requestAnimationFrame(() => {
                onScreen = performance.now() - perf.lastInput;
                undoWithDone = [...document.querySelectorAll("button")].some(
                  (button) => button.textContent === "Undo" && button.getClientRects().length > 0,
                );
              });
            }
          };
          const observer = new MutationObserver(tick);
          observer.observe(document.body, {
            attributes: true,
            childList: true,
            subtree: true,
            attributeFilter: ["data-status"],
          });
          tick();
          setTimeout(() => {
            observer.disconnect();
            resolve({ onScreen, sequence, undoWithDone });
          }, 3000);
        }),
      PAGE_DETAIL,
    );
    await page.locator('[data-slot="page-strip"]').getByRole("button", { name: "Mark Done", exact: true }).click();
    const { onScreen, sequence, undoWithDone } = await watch;
    timings.push(onScreen);
    expect(undoWithDone, "Undo must be on screen in the frame that shows Done").toBe(true);
    expect(
      sequence.filter((value) => value !== "gone"),
      "Detail must go to Done once and stay there",
    ).toEqual(["in_progress", "done"]);
    await answerIsItLive(page, "not yet");
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(status).toHaveAttribute("data-status", "in_progress", { timeout: 10_000 });
  }
  await actionsSettled(page, actions);
  test.skip(timings.length === 0, "No In progress Request to mark Done in this workspace.");
  report("Mark Done on detail, input to on screen", timings, "ms", BUDGET.markDoneOnScreen.target);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.markDoneOnScreen.limit * TOLERANCE);
});
