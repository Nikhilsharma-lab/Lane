import { expect, type CDPSession, type Page, type Request } from "@playwright/test";

/**
 * Plan item 1.15b: the §2.2 performance budgets, measured against a running
 * production build (`next start` locally, or the staging deployment).
 *
 * Skipped unless LANE_PERF_BASE_URL is set; playwright.config.ts then runs only
 * the "perf" project, starts no server and provisions nothing. The spec signs in
 * with a Playwright storage state the operator saved for a member of a workspace
 * that has Requests and a "Conversion rate" Metric definition in its Metrics library (new workspaces start empty,
 * #530; add it in Settings → Metrics) (LANE_PERF_STORAGE_STATE), and it reads data only, except
 * the Mark Done check, which runs only with LANE_PERF_MUTATE=1 and undoes itself.
 * The workspace's Requests must fit on one page of the list (at most 50): a Request
 * marked Done regroups, and on a longer list it can move onto the next page, out of
 * the row check's sight. That check shows them all on one page first.
 *
 *   LANE_PERF_BASE_URL=http://localhost:3000 \
 *   LANE_PERF_STORAGE_STATE=.auth/perf-member.json \
 *   pnpm exec playwright test --project perf
 *
 * Optional: LANE_PERF_RUNS (default 5; at least 10 for the warm list's 4x checks
 * and C to the composer's title at 4x, #296), LANE_PERF_TOLERANCE (default 1.5, a
 * multiplier on every time budget so shared CI machines do not flake, except C to the composer's title at 4x, whose
 * 100 ms is #267's hard rule),
 * LANE_PERF_MUTATE=1.
 */

export const BASE_URL = process.env.LANE_PERF_BASE_URL;
export const STORAGE_STATE = process.env.LANE_PERF_STORAGE_STATE;
export const RUNS = Math.max(1, Number(process.env.LANE_PERF_RUNS ?? 5) || 5);
// #296: the 4x slowdown runs in the measuring browser, so whatever else that machine is doing moves single runs a long
// way (145 to 664 ms between rounds of 5 on main). The two interaction checks at 4x take at least 10 runs, so a busy
// moment can't move their p75 alone.
export const THROTTLED_RUNS = Math.max(RUNS, 10);
export const TOLERANCE = Math.max(1, Number(process.env.LANE_PERF_TOLERANCE ?? 1.5) || 1.5);
export const MUTATE = process.env.LANE_PERF_MUTATE === "1";

// §2.2 budgets. Where §2.2 gives a target and a hard limit, the spec reports
// the target and asserts the hard limit times LANE_PERF_TOLERANCE.
export const BUDGET = {
  visualResponse: { target: 50, limit: 100 }, // click or key to the next paint, p75
  viewSwitchInp: { target: 200, limit: 200 }, // status view switch at 4x CPU, p75, zero network
  detailContent: { target: 300, limit: 300 }, // list to detail, warm and prefetched, p75
  detailContentP95: 500,
  lcp: 1500, // warm, desktop
  ttfb: 400,
  cls: 0.02,
  markDoneOnScreen: { target: 50, limit: 100 }, // optimistic change in the next frame, p75
  skeleton: 100, // click to the loading frame (or the page) on screen, p75 (plan item 2.0)
  longFramesPerTransition: 2, // at 4x CPU, in a 300 ms transition
  composerFocus: 100, // C to the focused title on the first open, p75, also at 4x CPU (plan item 2.3)
  gateAcknowledgement: 100, // Review Request to the visible checking status, p75 (plan item 2.3)
  rowFocus: { target: 50, limit: 100 }, // J to the focused row on screen, p75 (plan item 2.4)
  heldJPrefetches: 1, // full detail prefetches while J is held over 10 rows (plan item 2.4)
  detailNeighbourPrefetches: 2, // full detail prefetches a Request page starts for its previous and next (plan item 2.5)
  unreadRoute: { target: 150, limit: 300 }, // GET /api/notifications/unread warm, requestStart to responseEnd, p75 (plan item 2.7)
  searchLocal: { target: 50, limit: 50 }, // keystroke to the first local search matches on screen, p75 (plan item 2.8)
  searchRoute: { target: 400, limit: 400 }, // GET /api/search warm, requestStart to responseEnd, p75 (plan item 2.8)
};

export type PerfWindow = Window & {
  __lanePerf: {
    events: { name: string; duration: number; interactionId: number; startTime: number }[];
    lcp: number;
    cls: number;
    longFrames: { startTime: number; duration: number; blockingDuration: number }[];
    lastInput: number;
  };
};

/** Observers installed before any app script runs, so buffered entries are kept. */
export function installObservers() {
  const perf: PerfWindow["__lanePerf"] = { events: [], lcp: 0, cls: 0, longFrames: [], lastInput: 0 };
  (window as unknown as PerfWindow).__lanePerf = perf;
  const observe = (
    type: string,
    callback: (entries: PerformanceEntryList) => void,
    extra: Record<string, unknown> = {},
  ) => {
    try {
      new PerformanceObserver((list) => callback(list.getEntries())).observe({
        type,
        buffered: true,
        ...extra,
      } as PerformanceObserverInit);
    } catch {
      /* Unsupported entry type in this browser: the metric stays empty. */
    }
  };
  observe(
    "event",
    (entries) => {
      for (const entry of entries as (PerformanceEventTiming & { interactionId?: number })[]) {
        perf.events.push({
          name: entry.name,
          duration: entry.duration,
          interactionId: entry.interactionId ?? 0,
          startTime: entry.startTime,
        });
      }
    },
    { durationThreshold: 16 },
  );
  observe("largest-contentful-paint", (entries) => {
    const last = entries.at(-1);
    if (last) perf.lcp = last.startTime;
  });
  observe("layout-shift", (entries) => {
    for (const entry of entries as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
      if (!entry.hadRecentInput) perf.cls += entry.value;
  });
  observe("long-animation-frame", (entries) => {
    for (const entry of entries as (PerformanceEntry & { blockingDuration?: number })[]) {
      perf.longFrames.push({
        startTime: entry.startTime,
        duration: entry.duration,
        blockingDuration: entry.blockingDuration ?? 0,
      });
    }
  });
  // The input timestamp that on-screen timings count from.
  addEventListener(
    "pointerdown",
    (event) => {
      perf.lastInput = event.timeStamp;
    },
    { capture: true },
  );
  addEventListener(
    "keydown",
    (event) => {
      perf.lastInput = event.timeStamp;
    },
    { capture: true },
  );
}

export const p75 = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * 0.75) - 1)] ?? NaN;
};

export const report = (label: string, values: number[], unit = "ms", target?: number) => {
  const digits = unit === "ms" ? 0 : 3;
  const goal = target === undefined ? "" : `, target ${target} ${unit}`;
  console.log(
    `[perf] ${label}: p75 ${p75(values).toFixed(digits)} ${unit}${goal} over ${values.length} runs (${values.map((value) => value.toFixed(digits)).join(", ")})`,
  );
};

/** True for a request that goes back to the server for RSC or page data. */
export const isRscRequest = (request: Request) =>
  /[?&]_rsc=/.test(request.url()) || request.url().includes("/_next/data") || request.headers()["rsc"] === "1";

export async function throttle(page: Page, rate: number): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  return cdp;
}

/** Longest Event Timing duration among interactions that started after `since`. */
export async function interactionDuration(page: Page, since: number) {
  await page.waitForTimeout(250); // entries are dispatched after the next paint
  return page.evaluate((start) => {
    const events = (window as unknown as PerfWindow).__lanePerf.events.filter(
      (entry) => entry.interactionId > 0 && entry.startTime >= start,
    );
    return events.reduce((max, entry) => Math.max(max, entry.duration), 0);
  }, since);
}

export const now = (page: Page) => page.evaluate(() => performance.now());

export async function openList(page: Page) {
  await page.goto("/");
  await expect(page.locator("[role=row][data-request-id]").first()).toBeVisible();
  // Let hydration, prefetch and the streamed unread count settle.
  await page.waitForLoadState("networkidle");
}

/** Spec #715 (#717): the status menu's one button, named by its view and its count in words. */
export const statusButton = (page: Page) =>
  page.getByRole("group", { name: "Request status", exact: true }).filter({ visible: true }).getByRole("button");
/** Opens the status menu and gives its item for a view (its name and count), to press: the press is what is timed. */
export async function statusItem(page: Page, label: string) {
  await statusButton(page).click();
  return page.getByRole("menuitemradio", { name: new RegExp(`^${label} \\d+$`) });
}
/** The status menu's button names the view once it is chosen. */
export const statusShown = (page: Page, label: string) =>
  expect(statusButton(page)).toHaveAccessibleName(new RegExp(`^${label} \\d+ Requests?$`));

// Plan item 2.12 (2026-10-21): on desktop a pointer click on a row opens the Request preview beside the list,
// which renders the same detail view (`[data-detail-peek]`). The Request page itself opens from the list with
// Enter on the focused row (as the row menu's "Open Request" does), which records the list's order for J and K.
export const PAGE_DETAIL = "[data-detail]:not([data-detail-peek])";

/** Opens the row's Request page with Enter. With `rest`, the row is focused that long first, for its rest prefetch. */
export async function openRequestPage(page: Page, row: ReturnType<Page["locator"]>, rest = 0) {
  await row.focus();
  if (rest) await page.waitForTimeout(rest);
  await page.keyboard.press("Enter");
}
