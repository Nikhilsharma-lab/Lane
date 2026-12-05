import { expect, test, type Page } from "@playwright/test";

import {
  BASE_URL,
  BUDGET,
  installObservers,
  isRscRequest,
  MUTATE,
  openList,
  p75,
  type PerfWindow,
  report,
  RUNS,
  STORAGE_STATE,
  TOLERANCE,
} from "./perf-fixtures";

test.skip(!BASE_URL, "Set LANE_PERF_BASE_URL to run the performance spec against a running app.");
test.skip(!STORAGE_STATE, "Set LANE_PERF_STORAGE_STATE to a saved, signed-in member session.");
test.describe.configure({ mode: "serial" });
test.use({ storageState: STORAGE_STATE });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installObservers);
});

// Plan item 2.7 and #204: the Inbox page. Mark read marks one item read and then unread again, so it runs
// only with LANE_PERF_MUTATE=1. The member needs at least one unread For-your-information item: seed it
// through the normal Request loop (a comment or a pickup) if the perf workspace has none.
const INBOX_ROW = "[data-inbox-item]";
const inboxBell = (page: Page) => page.getByRole("link", { name: /^Inbox/ });
const isShown = (locator: ReturnType<Page["locator"]>) =>
  locator.waitFor({ state: "visible", timeout: 10_000 }).then(
    () => true,
    () => false,
  );

test("mark read shows on the row and the badge in the next frame and never reverts", async ({ page }) => {
  test.skip(!MUTATE, "Set LANE_PERF_MUTATE=1 to measure mark read; it marks an Inbox item read and then unread again.");
  await openList(page);
  await inboxBell(page).click();
  const unreadRow = page.locator(`${INBOX_ROW}[data-unread]`).first();
  test.skip(!(await isShown(unreadRow)), "The member needs at least one unread Inbox item.");
  const id = await unreadRow.getAttribute("data-inbox-item");
  const row = page.locator(`[data-inbox-item="${id}"]`);
  const timings: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const before = await inboxBell(page).getAttribute("aria-label");
    // Records the time from the input to the first frame that shows the row read, and every value the
    // row's unread marker and the trigger's label take for 1.5 s after it (the no-revert gate).
    const watch = page.evaluate(
      (rowId) =>
        new Promise<{ onScreen: number; sequence: string[]; labels: string[] }>((resolve) => {
          const perf = (window as unknown as PerfWindow).__lanePerf;
          const sequence: string[] = [],
            labels: string[] = [];
          let onScreen = NaN,
            scheduled = false;
          const tick = () => {
            const element = document.querySelector(`[data-inbox-item="${rowId}"]`);
            const state = element ? (element.hasAttribute("data-unread") ? "unread" : "read") : "gone";
            if (sequence.at(-1) !== state) sequence.push(state);
            const label = document.querySelector('a[aria-label^="Inbox"]')?.getAttribute("aria-label") ?? "";
            if (labels.at(-1) !== label) labels.push(label);
            if (state === "read" && !scheduled) {
              scheduled = true;
              requestAnimationFrame(() => {
                onScreen = performance.now() - perf.lastInput;
              });
            }
          };
          const observer = new MutationObserver(tick);
          observer.observe(document.body, {
            attributes: true,
            childList: true,
            subtree: true,
            attributeFilter: ["data-unread", "aria-label"],
          });
          tick();
          setTimeout(() => {
            observer.disconnect();
            resolve({ onScreen, sequence, labels });
          }, 1500);
        }),
      id,
    );
    await row.getByRole("button", { name: /^Mark .+ read$/ }).click();
    const { onScreen, sequence, labels } = await watch;
    timings.push(onScreen);
    expect(
      sequence.filter((state) => state !== "gone"),
      "The row must go to read once and stay there",
    ).toEqual(["unread", "read"]);
    expect(labels.slice(1), "The badge must never return to the higher count").not.toContain(before);
    // Leave the data as found.
    await row.getByRole("button", { name: /^Mark .+ unread$/ }).click();
    await expect(row).toHaveAttribute("data-unread", "true", { timeout: 10_000 });
    await page.waitForTimeout(500); // the reconciling count read
  }
  report("mark read, input to on screen", timings, "ms", BUDGET.markDoneOnScreen.target);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.markDoneOnScreen.limit * TOLERANCE);
});

test("a window focus refreshes the unread count with one GET", async ({ page }) => {
  await openList(page);
  const rsc: string[] = [];
  const routeTimings: number[] = [];
  page.on("request", (request) => {
    if (isRscRequest(request)) rsc.push(request.url());
  });
  page.on("requestfinished", (request) => {
    if (!request.url().includes("/api/notifications/unread")) return;
    const timing = request.timing();
    routeTimings.push(timing.responseEnd - timing.requestStart);
  });
  for (let run = 0; run < RUNS; run++) {
    const before = routeTimings.length;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => routeTimings.length, { message: "A focus should start one count read" }).toBe(before + 1);
    await page.waitForTimeout(300);
    expect(routeTimings.length, "A focus must start exactly one count read").toBe(before + 1);
  }
  report(
    "GET /api/notifications/unread warm, requestStart to responseEnd",
    routeTimings,
    "ms",
    BUDGET.unreadRoute.target,
  );
  expect(rsc, "A focus must not request RSC or page data").toEqual([]);
  expect(p75(routeTimings)).toBeLessThanOrEqual(BUDGET.unreadRoute.limit * TOLERANCE);
});
