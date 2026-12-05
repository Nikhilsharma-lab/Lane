import { expect, test, type Browser, type Page } from "@playwright/test";

import {
  BASE_URL,
  BUDGET,
  installObservers,
  interactionDuration,
  now,
  openList,
  p75,
  type PerfWindow,
  report,
  RUNS,
  statusChip,
  STORAGE_STATE,
  throttle,
  THROTTLED_RUNS,
  TOLERANCE,
} from "./perf-fixtures";

test.skip(!BASE_URL, "Set LANE_PERF_BASE_URL to run the performance spec against a running app.");
test.skip(!STORAGE_STATE, "Set LANE_PERF_STORAGE_STATE to a saved, signed-in member session.");
test.describe.configure({ mode: "serial" });
test.use({ storageState: STORAGE_STATE });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installObservers);
});

test("warm page load and interactions at 4x CPU stay within LCP, CLS, INP and long-frame budgets", async ({ page }) => {
  await openList(page); // the cold load primes caches; the measured loads are warm
  const cdp = await throttle(page, 4);
  const lcp: number[] = [],
    ttfb: number[] = [],
    cls: number[] = [],
    inp: number[] = [],
    longFrames: number[] = [];
  try {
    for (let run = 0; run < THROTTLED_RUNS; run++) {
      await page.reload();
      await expect(page.locator("[role=row][data-request-id]").first()).toBeVisible();
      await page.waitForTimeout(1000); // LCP finalises on the first input; read it before interacting
      const load = await page.evaluate(() => {
        const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        const perf = (window as unknown as PerfWindow).__lanePerf;
        return {
          lcp: perf.lcp,
          cls: perf.cls,
          ttfb: navigation ? navigation.responseStart - navigation.startTime : NaN,
        };
      });
      lcp.push(load.lcp);
      cls.push(load.cls);
      ttfb.push(load.ttfb);

      let worst = 0;
      for (const label of ["Open", "All"]) {
        const chip = statusChip(page, label);
        if (!(await chip.isVisible())) continue;
        const since = await now(page);
        await chip.click();
        worst = Math.max(worst, await interactionDuration(page, since));
        // Long animation frames inside the 300 ms after the input.
        longFrames.push(
          await page.evaluate(
            (start) =>
              (window as unknown as PerfWindow).__lanePerf.longFrames.filter(
                (frame) => frame.startTime >= start && frame.startTime <= start + 300,
              ).length,
            since,
          ),
        );
      }
      inp.push(worst);
    }
  } finally {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }
  report("LCP at 4x CPU (warm)", lcp, "ms", BUDGET.lcp);
  report("TTFB (warm)", ttfb, "ms", BUDGET.ttfb);
  report("CLS", cls, "", BUDGET.cls);
  report("INP proxy at 4x CPU (worst interaction per load)", inp, "ms", BUDGET.viewSwitchInp.target);
  report("long animation frames per 300 ms transition at 4x CPU", longFrames, "frames", BUDGET.longFramesPerTransition);

  expect(p75(lcp)).toBeLessThanOrEqual(BUDGET.lcp * TOLERANCE);
  expect(p75(ttfb)).toBeLessThanOrEqual(BUDGET.ttfb * TOLERANCE);
  expect(p75(cls)).toBeLessThanOrEqual(BUDGET.cls * TOLERANCE);
  expect(p75(inp), "INP proxy at 4x CPU").toBeLessThanOrEqual(BUDGET.viewSwitchInp.limit * TOLERANCE);
  expect(p75(longFrames)).toBeLessThanOrEqual(BUDGET.longFramesPerTransition);
});

// Plan item 2.0: cold loads in a fresh context (empty cache), the frame's CLS
// on Request detail at desktop and phone widths, the list at phone width, and
// the skeleton after a client navigation.
const detailLinks = (page: Page) => page.locator("[role=row][data-request-id] a[href^='/requests/']");

async function coldLoadCls(browser: Browser, url: string, viewport: { width: number; height: number }, ready: string) {
  const cls: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    const context = await browser.newContext({ storageState: STORAGE_STATE, viewport, baseURL: BASE_URL });
    try {
      const page = await context.newPage();
      await page.addInitScript(installObservers);
      await page.goto(url);
      await expect(page.locator(ready).first()).toBeVisible();
      // The lazy Ask for review panel, the toolbar pills and the fonts settle.
      await page.waitForTimeout(1500);
      cls.push(await page.evaluate(() => (window as unknown as PerfWindow).__lanePerf.cls));
    } finally {
      await context.close();
    }
  }
  return cls;
}

test("Request detail cold loads stay within the CLS budget at 1440 and 390", async ({ browser, page }) => {
  await openList(page);
  const href = await detailLinks(page).first().getAttribute("href");
  expect(href, "The workspace needs at least one Request").toBeTruthy();
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    const cls = await coldLoadCls(browser, href!, viewport, "#problem");
    report(`Request detail CLS, cold load at ${viewport.width}`, cls, "", BUDGET.cls);
    expect(p75(cls), `Request detail CLS, cold load at ${viewport.width}`).toBeLessThanOrEqual(BUDGET.cls * TOLERANCE);
  }
});

test("Requests list cold loads at 390 stay within the CLS budget", async ({ browser }) => {
  const cls = await coldLoadCls(browser, "/", { width: 390, height: 844 }, "[role=row][data-request-id]");
  report("Requests list CLS, cold load at 390", cls, "", BUDGET.cls);
  expect(p75(cls)).toBeLessThanOrEqual(BUDGET.cls * TOLERANCE);
});

test("/intake cold loads stay within the CLS budget at 1440 and 390", async ({ browser }) => {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    // /intake is a launcher under the page strip (2026-10-13); its New Request link is the loaded content.
    const cls = await coldLoadCls(
      browser,
      "/intake",
      viewport,
      'section[aria-label="Start a Request"] a[aria-haspopup="dialog"]',
    );
    report(`/intake CLS, cold load at ${viewport.width}`, cls, "", BUDGET.cls);
    expect(p75(cls)).toBeLessThanOrEqual(BUDGET.cls * TOLERANCE);
  }
});
