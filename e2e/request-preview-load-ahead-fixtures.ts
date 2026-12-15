import { expect, type Page } from "./helpers/test";

/* #258, #636: what request-preview-load-ahead.spec.ts watches: the Request reads, the skeleton and what an
   opening waits on. */

export const READ = /\/api\/requests\/([0-9a-f-]{36})\?/;
export const ROW = '[data-request-grid] [role="row"][data-request-id]';
// Nothing being read can only be shown over a window: several times the 80 ms rest that starts a read.
export const NO_READ_WINDOW_MS = 400;

type SkeletonWatch = Window & { sawPreviewSkeleton: string | false };

/** Every Request read the page makes through the Request read route, in order. */
export function recordReads(page: Page) {
  const reads: string[] = [];
  page.on("request", (request) => {
    const match = request.method() === "GET" ? READ.exec(request.url()) : null;
    if (match) reads.push(match[1]);
  });
  return reads;
}

/** Holds every Request read for `ms`, so a read is still in flight when the preview opens. Returns the undo. */
export async function slowReads(page: Page, ms: number) {
  await page.route(READ, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });
  return () => page.unroute(READ);
}

/** Notes whether the preview's Request skeleton is ever drawn from now on. */
export async function watchForSkeleton(page: Page) {
  await page.evaluate(() => {
    const watch = window as unknown as SkeletonWatch;
    watch.sawPreviewSkeleton = false;
    // The skeleton shown while the Request is read. (The panel's own loading state, while the preview's code
    // arrives, is a dev server compiling that code on first use; a production build has it long before.)
    const check = () => {
      const skeleton = document.querySelector('[data-skeleton="request-preview"]');
      if (skeleton) watch.sawPreviewSkeleton = skeleton.outerHTML.slice(0, 120);
    };
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
}
export const sawSkeleton = (page: Page) => page.evaluate(() => (window as unknown as SkeletonWatch).sawPreviewSkeleton);

type Opening = { clickAt: number | null; contentAt: number | null; panelLoading: boolean };
type OpeningWatch = Window & { previewOpening: Opening };

/**
 * #259: what the next click's preview waits on: the scripts the page starts between the click and the Request's
 * title showing in the preview, and whether the panel's own loading state (its code not ready) is drawn first.
 * After a rest both stay empty, so the first preview on a page shows as fast as later ones. Call the returned
 * check once the content shows.
 */
export async function watchOpening(page: Page) {
  await page.evaluate(() => {
    const opening: Opening = { clickAt: null, contentAt: null, panelLoading: false };
    (window as unknown as OpeningWatch).previewOpening = opening;
    performance.setResourceTimingBufferSize(2000);
    performance.clearResourceTimings();
    addEventListener(
      "click",
      () => {
        opening.clickAt = performance.now();
      },
      { capture: true, once: true },
    );
    const check = () => {
      const panel = document.querySelector("[data-request-peek]");
      if (opening.clickAt === null || opening.contentAt !== null || !panel) return;
      if (panel.querySelector('[aria-label="Loading Request preview"]')) opening.panelLoading = true;
      if (panel.querySelector("h2") && !panel.querySelector("[data-skeleton]")) opening.contentAt = performance.now();
    };
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  return () =>
    page.evaluate(() => {
      const { clickAt, contentAt, panelLoading } = (window as unknown as OpeningWatch).previewOpening;
      const scripts = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter(
          (entry) =>
            entry.initiatorType === "script" &&
            entry.startTime >= (clickAt ?? Infinity) &&
            entry.startTime <= (contentAt ?? Infinity),
        )
        .map((entry) => new URL(entry.name).pathname);
      return { shown: contentAt !== null, scripts, panelLoading };
    });
}

/** Opens `path`, pointer out of the way, and waits until the app is live: the New Request composer's idle preload marks a hydrated page. */
export async function openLive(page: Page, path: string) {
  await page.mouse.move(5, 5);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
}

/** Holds J past several rows: each press lands well inside the rest delay. */
export async function holdJ(page: Page, presses: number) {
  for (let index = 0; index < presses; index++) await page.keyboard.press("j");
}
