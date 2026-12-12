import { expect, test, type Page, type Route } from "./helpers/test";

import {
  BASE_URL,
  BUDGET,
  installObservers,
  now,
  openList,
  p75,
  type PerfWindow,
  report,
  RUNS,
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

// Plan item 2.3: the New Request composer. Each run loads the list afresh, so
// every C is the composer's first open in that document, and waits for the
// idle preload (data-composer-ready) the way a person reading the list would.
// Nothing here creates a Request: the gate check holds Review Request's server
// action in the browser and aborts it, so no AI call or database write happens.
const LOADING_COMPOSER = '[role="status"][aria-label="Loading New Request"]';

async function openListForComposer(page: Page) {
  await openList(page);
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 10_000 });
  // The search pane and palette load ahead at the same moment as the form (after-page-load.ts) and arrive just after
  // it; a person reading the list presses C once they are in, not during their evaluation.
  await page.waitForLoadState("networkidle");
  // Nothing focused, so C reaches the page's shortcut.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

type ComposerFocusWindow = Window & { __laneComposerFocus: Promise<{ focus: number; loading: boolean }> };

/**
 * Starts watching in the page and resolves once the watcher is in place; the function it returns resolves with the
 * time from the last input to the title taking focus, and whether a loading status ever mounted. Awaited before the
 * key is pressed: at 4x CPU an unawaited watcher could start after the title had already taken focus.
 */
const watchComposerFocus = async (page: Page) => {
  await page.evaluate((selector) => {
    (window as unknown as ComposerFocusWindow).__laneComposerFocus = new Promise((resolve, reject) => {
      const perf = (window as unknown as PerfWindow).__lanePerf;
      let loading = false;
      const observer = new MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes) {
            if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) loading = true;
          }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      const onFocus = (event: FocusEvent) => {
        if ((event.target as HTMLElement | null)?.id !== "intake-title") return;
        document.removeEventListener("focusin", onFocus);
        observer.disconnect();
        resolve({ focus: performance.now() - perf.lastInput, loading });
      };
      document.addEventListener("focusin", onFocus);
      setTimeout(() => {
        observer.disconnect();
        reject(new Error("The composer's title never took focus"));
      }, 10_000);
    });
  }, LOADING_COMPOSER);
  return () => page.evaluate(() => (window as unknown as ComposerFocusWindow).__laneComposerFocus);
};

test("C opens the composer with its title focused within 100 ms, with no loading status, also at 4x CPU", async ({
  page,
}) => {
  const timings: Record<number, number[]> = { 1: [], 4: [] };
  for (const rate of [1, 4]) {
    for (let run = 0; run < (rate === 4 ? THROTTLED_RUNS : RUNS); run++) {
      await openListForComposer(page);
      const cdp = await throttle(page, rate);
      try {
        const watched = await watchComposerFocus(page);
        await page.keyboard.press("c");
        const { focus, loading } = await watched();
        expect(loading, "The first open after the preload must not show a loading status").toBe(false);
        timings[rate].push(focus);
      } finally {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      }
      await expect(page.getByRole("dialog", { name: "New Request" })).toBeVisible();
    }
  }
  report("C to focused title, first open", timings[1], "ms", BUDGET.composerFocus);
  report("C to focused title, first open at 4x CPU", timings[4], "ms", BUDGET.composerFocus);
  expect(p75(timings[1])).toBeLessThanOrEqual(BUDGET.composerFocus * TOLERANCE);
  // #267's hard rule: at 4x CPU the 100 ms holds as it is, with no allowance for a shared machine (measure on a quiet one).
  expect(p75(timings[4]), "C to focused title at 4x CPU").toBeLessThanOrEqual(BUDGET.composerFocus);
});

test("the composer dialog enters with at most 2 long animation frames at 4x CPU", async ({ page }) => {
  const longFrames: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    await openListForComposer(page);
    const cdp = await throttle(page, 4);
    try {
      const since = await now(page);
      await page.keyboard.press("c");
      await expect(page.getByRole("dialog", { name: "New Request" })).toBeVisible();
      await page.waitForTimeout(400); // the 240 ms entrance plus the frames that report it
      longFrames.push(
        await page.evaluate(
          (start) =>
            (window as unknown as PerfWindow).__lanePerf.longFrames.filter(
              (frame) => frame.startTime >= start && frame.startTime <= start + 300,
            ).length,
          since,
        ),
      );
    } finally {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    }
  }
  report(
    "long animation frames in the composer's 300 ms entrance at 4x CPU",
    longFrames,
    "frames",
    BUDGET.longFramesPerTransition,
  );
  expect(p75(longFrames)).toBeLessThanOrEqual(BUDGET.longFramesPerTransition);
});

test("Review Request acknowledges within 100 ms and an unavailable review keeps the draft", async ({ page }) => {
  const draft = {
    title: "Perf check: the review answers at once",
    description: "A held review must show its checking status within a frame and keep this text when it fails.",
    metric: "Conversion rate", // a definition the perf workspace's library must have (perf-fixtures.ts)
    current: "62",
  };
  const timings: number[] = [];
  for (let run = 0; run < RUNS; run++) {
    await openListForComposer(page);
    // A draft from the previous run would be restored; start clean.
    await page.evaluate(() => window.sessionStorage.clear());
    await page.keyboard.press("c");
    const dialog = page.getByRole("dialog", { name: "New Request" });
    await expect(dialog.getByRole("textbox", { name: "Request title" })).toBeFocused();
    await dialog.getByRole("textbox", { name: "Request title" }).fill(draft.title);
    await dialog.getByRole("textbox", { name: "Description" }).fill(draft.description);
    // #195: Expected impact is a Metric from the workspace's library. The library is read by a server action,
    // so the Metric is picked before server actions are held.
    await dialog.getByRole("radio", { name: "Metric", exact: true }).click();
    await dialog.getByRole("combobox", { name: "Metric", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Choose a metric" })
      .getByRole("option", { name: draft.metric, exact: true })
      // The library's definition, listed above the Standard metric of the same name (#529).
      .first()
      .click();
    await dialog.getByRole("spinbutton", { name: "Current value" }).fill(draft.current);
    await dialog.getByRole("spinbutton", { name: /^Goal after release/ }).fill("80");

    // Hold every server action from here on in the browser, then abort it.
    const held: Route[] = [];
    const hold = (route: Route) => {
      if (route.request().method() === "POST" && route.request().headers()["next-action"]) held.push(route);
      else void route.continue();
    };
    await page.route("**/*", hold);
    try {
      const acknowledged = page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const perf = (window as unknown as PerfWindow).__lanePerf;
            const shown = () =>
              [...document.querySelectorAll('[role="status"]')].some(
                (node) =>
                  node.textContent === "Checking whether this describes a problem…" && node.getClientRects().length > 0,
              );
            const observer = new MutationObserver(() => {
              if (shown()) {
                observer.disconnect();
                requestAnimationFrame(() => resolve(performance.now() - perf.lastInput));
              }
            });
            observer.observe(document.body, { childList: true, subtree: true, characterData: true });
            setTimeout(() => {
              observer.disconnect();
              reject(new Error("The checking status never showed"));
            }, 10_000);
          }),
      );
      await dialog.getByRole("button", { name: "Review Request" }).click();
      timings.push(await acknowledged);
      await expect
        .poll(() => held.length, { message: "Review Request should call its server action" })
        .toBeGreaterThan(0);
      for (const route of held.splice(0)) await route.abort("failed");
      await expect(dialog.getByText("Lane’s AI can’t check this right now")).toBeVisible();
      await expect(dialog.getByText("Your text is still here.")).toBeVisible();
      await expect(dialog.getByRole("textbox", { name: "Request title" })).toHaveValue(draft.title);
      await expect(dialog.getByRole("textbox", { name: "Description" })).toHaveValue(draft.description);
      await expect(dialog.getByRole("combobox", { name: "Metric", exact: true })).toHaveText(draft.metric);
      await expect(dialog.getByRole("spinbutton", { name: "Current value" })).toHaveValue(draft.current);
    } finally {
      await page.unroute("**/*", hold);
      for (const route of held.splice(0)) await route.abort("failed");
    }
    await page.evaluate(() => window.sessionStorage.clear());
  }
  report("Review Request to the visible checking status", timings, "ms", BUDGET.gateAcknowledgement);
  expect(p75(timings)).toBeLessThanOrEqual(BUDGET.gateAcknowledgement * TOLERANCE);
});
