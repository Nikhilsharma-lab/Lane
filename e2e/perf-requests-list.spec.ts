import { expect, test, type Page, type Request } from "@playwright/test";

import {
  BASE_URL,
  BUDGET,
  installObservers,
  interactionDuration,
  isRscRequest,
  now,
  openList,
  p75,
  type PerfWindow,
  report,
  RUNS,
  statusChip,
  STORAGE_STATE,
  throttle,
  TOLERANCE,
} from "./perf-fixtures";

test.skip(!BASE_URL, "Set LANE_PERF_BASE_URL to run the performance spec against a running app.");
test.skip(!STORAGE_STATE, "Set LANE_PERF_STORAGE_STATE to a saved, signed-in member session.");
test.describe.configure({ mode: "serial" });
test.use({ storageState: STORAGE_STATE });

/** Resolves once no RSC request has started for `quietMs` (at most `limitMs`). */
async function rscQuiet(page: Page, quietMs = 500, limitMs = 5000) {
  let last = Date.now();
  const seen = (request: Request) => {
    if (isRscRequest(request)) last = Date.now();
  };
  page.on("request", seen);
  try {
    const start = Date.now();
    while (Date.now() - last < quietMs && Date.now() - start < limitMs) await page.waitForTimeout(100);
  } finally {
    page.off("request", seen);
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installObservers);
});

test("status view switch responds in the next frame with zero network", async ({ page }) => {
  await openList(page);
  // A view's rows coming on screen for the first time start Next's normal viewport prefetches of their Requests.
  // One unmeasured pass over the views lets those finish first (a row that leaves the screen before its prefetch
  // starts would only start it later); a switch itself must then make no request at all.
  for (const label of ["Open", "In progress", "Done", "All"]) {
    const chip = statusChip(page, label);
    if (!(await chip.isVisible())) continue;
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await rscQuiet(page);
  }
  const rsc: string[] = [];
  page.on("request", (request) => {
    if (isRscRequest(request)) rsc.push(request.url());
  });

  const durations: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    for (const label of ["Open", "In progress", "Done", "All"]) {
      const chip = statusChip(page, label);
      if (!(await chip.isVisible())) continue; // folded into "N more" at narrow widths
      const since = await now(page);
      await chip.click();
      await expect(chip).toHaveAttribute("aria-pressed", "true");
      durations.push(await interactionDuration(page, since));
    }
  }
  report("status chip, input to next paint", durations, "ms", BUDGET.visualResponse.target);
  expect(rsc, "A status view switch must not request RSC or page data").toEqual([]);
  // Event Timing durations are rounded to 8 ms.
  expect(p75(durations)).toBeLessThanOrEqual(BUDGET.visualResponse.limit * TOLERANCE);
});

// Plan item 2.4: every other way the list view changes in the browser, at 4x CPU:
// the sidebar's Project and No Project links, Group by, and typing in the title filter.
test("sidebar Project, No Project, Group by and title typing make zero network requests within the INP budget at 4x CPU", async ({
  page,
}) => {
  await openList(page);
  const rsc: string[] = [];
  // A Project view shows rows that were below the fold, and their links prefetch their Request pages on coming into
  // view, as on a scroll. Only data the view change itself asks for counts.
  page.on("request", (request) => {
    if (isRscRequest(request) && !request.headers()["next-router-prefetch"]) rsc.push(request.url());
  });
  const durations: number[] = [];
  const cdp = await throttle(page, 4);
  try {
    const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
    const measure = async (act: () => Promise<void>) => {
      const since = await now(page);
      await act();
      durations.push(await interactionDuration(page, since));
    };
    for (let run = 0; run < RUNS; run++) {
      if (await sidebar.isVisible()) {
        // Only the Projects group: the sidebar's first link is now New Request, which opens the composer.
        const project = sidebar
          .getByRole("group", { name: "Projects" })
          .getByRole("link")
          .filter({ hasNotText: /^No Project$/ })
          .first();
        if (await project.count()) await measure(() => project.click());
        await measure(() => sidebar.getByRole("link", { name: "No Project" }).click());
        await measure(() => sidebar.getByRole("link", { name: /^(All|My) Requests$/ }).click());
      }
      await page.getByRole("button", { name: "Display" }).click();
      for (const option of ["No grouping", "Status"]) {
        await page.getByRole("combobox", { name: "Group by" }).click();
        await measure(() => page.getByRole("option", { name: option }).click());
        // The chosen option closes under the pointer, leaving it on a Request title: a person resting there starts that
        // Request's load-ahead, which is the row's doing, not the view change's. The pointer moves off the list.
        await page.mouse.move(page.viewportSize()!.width - 1, 1);
      }
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Filter by title" }).click();
      const title = page.getByRole("searchbox", { name: "Filter by title" });
      for (const key of ["e", "Backspace"]) await measure(() => title.press(key));
      await page.keyboard.press("Escape");
    }
  } finally {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }
  report("sidebar, Group by and title filter view changes at 4x CPU", durations, "ms", BUDGET.viewSwitchInp.target);
  expect(rsc, "A view change must not request RSC or page data").toEqual([]);
  expect(p75(durations)).toBeLessThanOrEqual(BUDGET.viewSwitchInp.limit * TOLERANCE);
});

// Plan item 2.4: the keyboard model on the production build.
type RowFocusWindow = Window & { __laneRowFocus: Promise<number> };

test("J moves focus to the next row and paints it within the visual budget", async ({ page }) => {
  await openList(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("j"); // from outside the grid, J lands on its tab stop
  await expect(page.locator('[role=row][tabindex="0"]')).toBeFocused();
  const timings: number[] = [];
  for (let run = 0; run < Math.max(RUNS, 5); run++) {
    // In place before J is pressed: focus moves within milliseconds, so an unawaited watcher could miss it (#293).
    await page.evaluate(() => {
      (window as unknown as RowFocusWindow).__laneRowFocus = new Promise<number>((resolve, reject) => {
        const perf = (window as unknown as PerfWindow).__lanePerf;
        const onFocus = () => {
          document.removeEventListener("focusin", onFocus);
          requestAnimationFrame(() => resolve(performance.now() - perf.lastInput));
        };
        document.addEventListener("focusin", onFocus);
        setTimeout(() => {
          document.removeEventListener("focusin", onFocus);
          reject(new Error("J moved focus nowhere"));
        }, 10_000);
      });
    });
    await page.keyboard.press("j");
    timings.push(await page.evaluate(() => (window as unknown as RowFocusWindow).__laneRowFocus));
  }
  report("J to the next row focused and painted", timings, "ms", BUDGET.rowFocus.target);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.rowFocus.limit * TOLERANCE);
});

test("holding J over 10 rows starts at most one full detail prefetch", async ({ page }) => {
  await openList(page); // the viewport prefetches settle here
  const prefetched: string[] = [];
  page.on("request", (request) => {
    if (isRscRequest(request) && new URL(request.url()).pathname.startsWith("/requests/"))
      prefetched.push(request.url());
  });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("j");
  // A held key repeats about every 30 ms; each row's 80 ms rest timer is cancelled by the next.
  for (let step = 0; step < 10; step++) {
    await page.keyboard.press("j");
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(500); // the last row's rest prefetch, if any
  report(
    "full detail prefetches while J is held over 10 rows",
    [prefetched.length],
    "requests",
    BUDGET.heldJPrefetches,
  );
  expect(prefetched.length).toBeLessThanOrEqual(BUDGET.heldJPrefetches);
});

test("a sidebar toggle at 4x CPU changes the content width once with at most 2 long animation frames", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openList(page);
  const widthChanges: number[] = [],
    longFrames: number[] = [];
  const cdp = await throttle(page, 4);
  try {
    for (let run = 0; run < RUNS; run++) {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const since = await now(page);
      const sampled = page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const main = document.querySelector("#lane-main")!;
            const widths = new Set<number>([Math.round(main.getBoundingClientRect().width)]);
            const end = performance.now() + 500;
            const sample = () => {
              widths.add(Math.round(main.getBoundingClientRect().width));
              if (performance.now() < end) requestAnimationFrame(sample);
              else resolve(widths.size - 1);
            };
            requestAnimationFrame(sample);
          }),
      );
      await page.keyboard.press("BracketLeft");
      widthChanges.push(await sampled);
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
  } finally {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }
  report("content width changes per sidebar toggle", widthChanges, "changes", 1);
  report("long animation frames per sidebar toggle at 4x CPU", longFrames, "frames", BUDGET.longFramesPerTransition);
  for (const changes of widthChanges) expect(changes).toBeLessThanOrEqual(1);
  expect(p75(longFrames)).toBeLessThanOrEqual(BUDGET.longFramesPerTransition);
});
