import { expect, test, type Page } from "@playwright/test";

import {
  BASE_URL,
  BUDGET,
  installObservers,
  isRscRequest,
  openList,
  openRequestPage,
  p75,
  PAGE_DETAIL,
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

test("list to detail, warm and prefetched, shows content within budget", async ({ page }) => {
  await openList(page);
  const rows = page.locator("[role=row][data-request-id]");
  const count = Math.min(await rows.count(), RUNS);
  expect(count, "The workspace needs at least one Request").toBeGreaterThan(0);

  const timings: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const content = page.evaluate(
      (selector) =>
        new Promise<number>((resolve, reject) => {
          const perf = (window as unknown as PerfWindow).__lanePerf;
          const done = () => {
            if (document.querySelector(selector)) {
              observer.disconnect();
              resolve(performance.now() - perf.lastInput);
              return true;
            }
            return false;
          };
          const observer = new MutationObserver(() => {
            done();
          });
          observer.observe(document.body, { childList: true, subtree: true });
          setTimeout(() => {
            observer.disconnect();
            reject(new Error("Detail content did not appear"));
          }, 10_000);
        }),
      `${PAGE_DETAIL} #problem`,
    );
    // The row's rest prefetch (plan item 2.4) plus the viewport prefetch.
    await openRequestPage(page, rows.nth(run % count), 600);
    timings.push(await content);
    await page.goBack();
    await expect(page.locator("[role=row][data-request-id]").first()).toBeVisible();
  }
  report("list to detail content (warm)", timings, "ms", BUDGET.detailContent.target);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.detailContent.limit * TOLERANCE);
  // The p95 hard limit, approximated by the maximum of a small sample.
  expect(Math.max(...timings)).toBeLessThanOrEqual(BUDGET.detailContentP95 * TOLERANCE);
});

// Plan item 2.5: Request detail. Opening a Request from the list records the
// list's order; J then moves to the next Request, whose page the detail has
// already prefetched once idle. #problem marks the loaded page only.
async function openDetailFromList(page: Page, index: number) {
  await openList(page);
  const rows = page.locator("[role=row][data-request-id]");
  const count = await rows.count();
  const row = rows.nth(index % Math.max(1, count - 1));
  const id = await row.getAttribute("data-request-id");
  await openRequestPage(page, row);
  await expect(page.locator(`${PAGE_DETAIL}[data-request-id="${id}"] #problem`)).toBeVisible({ timeout: 10_000 });
  return id;
}

test("J on Request detail shows the next Request within budget when prefetched", async ({ page }) => {
  const timings: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    await openDetailFromList(page, run);
    await page.waitForTimeout(800); // the idle neighbour prefetch
    const next = page.locator('[data-detail-sequence="next"]');
    const href = await next.getAttribute("data-href");
    test.skip(!href, "The workspace needs at least two Requests in the list's order.");
    const nextId = href!.split("/").pop();
    const content = page.evaluate(
      ({ id, selector }) =>
        new Promise<number>((resolve, reject) => {
          const perf = (window as unknown as PerfWindow).__lanePerf;
          const done = () => {
            if (document.querySelector(`${selector}[data-request-id="${id}"] #problem`)) {
              observer.disconnect();
              resolve(performance.now() - perf.lastInput);
              return true;
            }
            return false;
          };
          const observer = new MutationObserver(() => {
            done();
          });
          observer.observe(document.body, { childList: true, subtree: true });
          setTimeout(() => {
            observer.disconnect();
            reject(new Error("The next Request did not appear"));
          }, 10_000);
        }),
      { id: nextId, selector: PAGE_DETAIL },
    );
    await page.keyboard.press("j");
    timings.push(await content);
  }
  report("J to the next Request's content (prefetched)", timings, "ms", BUDGET.detailContent.target);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.detailContent.limit * TOLERANCE);
  expect(Math.max(...timings)).toBeLessThanOrEqual(BUDGET.detailContentP95 * TOLERANCE);
});

test("a Request page starts at most two full detail prefetches", async ({ page }) => {
  await openList(page);
  const prefetches = new Set<string>();
  let current = "";
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (isRscRequest(request) && url.pathname.startsWith("/requests/") && url.pathname !== current)
      prefetches.add(url.pathname);
  });
  const row = page.locator("[role=row][data-request-id]").first();
  current = `/requests/${await row.getAttribute("data-request-id")}`;
  await openRequestPage(page, row);
  await expect(page.locator(`${PAGE_DETAIL} #problem`)).toBeVisible({ timeout: 10_000 });
  prefetches.clear(); // only what the Request page starts itself
  await page.waitForTimeout(1500);
  report(
    "full detail prefetches started by one Request page",
    [prefetches.size],
    "requests",
    BUDGET.detailNeighbourPrefetches,
  );
  expect(prefetches.size).toBeLessThanOrEqual(BUDGET.detailNeighbourPrefetches);
});

test("a Request page shows its skeleton within 100 ms, and the swap does not shift", async ({ page }) => {
  await openList(page);
  const rows = page.locator("[role=row][data-request-id]");
  const count = Math.min(await rows.count(), RUNS);
  expect(count, "The workspace needs at least one Request").toBeGreaterThan(0);
  // Hold every RSC response for a Request page, so the loading frame has to show.
  const hold = "**/requests/**";
  await page.route(hold, async (route) => {
    if (isRscRequest(route.request())) await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });

  const timings: number[] = [],
    shifts: number[] = [];
  try {
    for (let run = 0; run < RUNS; run++) {
      const shown = page.evaluate(
        (detail) =>
          new Promise<{ onScreen: number; clsBefore: number }>((resolve, reject) => {
            const perf = (window as unknown as PerfWindow).__lanePerf;
            const done = () => {
              if (!document.querySelector(`[data-skeleton] [data-slot="page-strip"], ${detail} #problem`)) return;
              observer.disconnect();
              resolve({ onScreen: performance.now() - perf.lastInput, clsBefore: perf.cls });
            };
            const observer = new MutationObserver(done);
            observer.observe(document.body, { childList: true, subtree: true });
            setTimeout(() => {
              observer.disconnect();
              reject(new Error("Neither the skeleton nor the Request appeared"));
            }, 10_000);
          }),
        PAGE_DETAIL,
      );
      await openRequestPage(page, rows.nth(run % count));
      const { onScreen, clsBefore } = await shown;
      timings.push(onScreen);
      await expect(page.locator(`${PAGE_DETAIL} #problem`)).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(1000);
      shifts.push(
        await page.evaluate((before) => (window as unknown as PerfWindow).__lanePerf.cls - before, clsBefore),
      );
      await page.goBack();
      await expect(page.locator("[role=row][data-request-id]").first()).toBeVisible();
    }
  } finally {
    await page.unroute(hold);
  }
  report("Enter to the Request skeleton on screen", timings, "ms", BUDGET.skeleton);
  report("CLS over the skeleton to Request swap", shifts, "", BUDGET.cls);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.skeleton * TOLERANCE);
  expect(p75(shifts), "CLS over the skeleton to Request swap").toBeLessThanOrEqual(BUDGET.cls * TOLERANCE);
});
