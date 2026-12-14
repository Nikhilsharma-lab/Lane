import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, seedPreviewFixtures } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, signInTestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { productionBuildStep } from "./helpers/production-build";

/**
 * #258 (speed fix 2): resting on a row, or keyboard focus stopping on one, reads its Request into the
 * preview's memory before the preview opens, so opening it shows the Request at once. Only where the
 * preview is offered (1280px and wider with a mouse), and only the row a held J stops on. A read ahead
 * and the preview's open share one read: a Request is never read twice at once.
 */

const TITLES = [
  "Preview ahead one",
  "Preview ahead two",
  "Preview ahead three",
  "Preview ahead four",
  "Preview ahead five",
];
const READ = /\/api\/requests\/([0-9a-f-]{36})\?/;
const ROW = '[data-request-grid] [role="row"][data-request-id]';
// Nothing being read can only be shown over a window: several times the 80 ms rest that starts a read.
const NO_READ_WINDOW_MS = 400;

type SkeletonWatch = Window & { sawPreviewSkeleton: string | false };

/** Every Request read the page makes through the Request read route, in order. */
function recordReads(page: Page) {
  const reads: string[] = [];
  page.on("request", (request) => {
    const match = request.method() === "GET" ? READ.exec(request.url()) : null;
    if (match) reads.push(match[1]);
  });
  return reads;
}

/** Holds every Request read for `ms`, so a read is still in flight when the preview opens. Returns the undo. */
async function slowReads(page: Page, ms: number) {
  await page.route(READ, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });
  return () => page.unroute(READ);
}

/** Notes whether the preview's Request skeleton is ever drawn from now on. */
async function watchForSkeleton(page: Page) {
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
const sawSkeleton = (page: Page) => page.evaluate(() => (window as unknown as SkeletonWatch).sawPreviewSkeleton);

type Opening = { clickAt: number | null; contentAt: number | null; panelLoading: boolean };
type OpeningWatch = Window & { previewOpening: Opening };

/**
 * #259: what the next click's preview waits on: the scripts the page starts between the click and the Request's
 * title showing in the preview, and whether the panel's own loading state (its code not ready) is drawn first.
 * After a rest both stay empty, so the first preview on a page shows as fast as later ones. Call the returned
 * check once the content shows.
 */
async function watchOpening(page: Page) {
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
async function openLive(page: Page, path: string) {
  await page.mouse.move(5, 5);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
}

/** Holds J past several rows: each press lands well inside the rest delay. */
async function holdJ(page: Page, presses: number) {
  for (let index = 0; index < presses; index++) await page.keyboard.press("j");
}

test("the Request preview loads ahead on the Requests list and the Inbox", async ({ browser, page }) => {
  // A dev server compiles the list, the Inbox and the read route on first use.
  test.setTimeout(300_000);
  const user = await createTestUser("preview-ahead");
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    // A cold dev server compiles sign-in on the first visit; give it that time once.
    await page.goto("/login", { waitUntil: "domcontentloaded", timeout: 120_000 });
    const orgId = await provisionAndSignIn(page, user, {
      name: "Preview Ahead Test",
      workspaceName: "Preview Ahead Workspace",
    });
    await seedPreviewFixtures(user.id, TITLES);
    const reads = recordReads(page);
    const preview = page.getByRole("region", { name: "Request preview" });

    await test.step("Requests list: resting on a row reads it before the preview opens", async () => {
      await openLive(page, "/");
      const rows = page.locator(ROW);
      await expect(rows).toHaveCount(TITLES.length);
      const ids = await rows.evaluateAll((elements) =>
        elements.map((element) => (element as HTMLElement).dataset.requestId!),
      );
      expect(reads).toEqual([]);

      const title = rows.nth(1).locator("a[data-request-title]");
      const readAhead = page.waitForResponse((response) => response.url().includes(`/api/requests/${ids[1]}?`), {
        timeout: 60_000,
      });
      await title.hover();
      await readAhead;
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
      expect(reads).toEqual([ids[1]]);

      // Resting again while the copy is fresh reads nothing more.
      await page.mouse.move(5, 5);
      await title.hover();
      await page.waitForTimeout(NO_READ_WINDOW_MS);
      expect(reads).toEqual([ids[1]]);

      await watchForSkeleton(page);
      const opening = await watchOpening(page);
      await title.click();
      await expect(preview).toHaveAttribute("data-request-id", ids[1]);
      await expect(
        preview.getByRole("heading", { level: 2, name: (await title.textContent())!, exact: true }),
      ).toBeVisible();
      expect(await sawSkeleton(page)).toBe(false);
      // #259: the rest loaded all of the preview's code, so the first opening on this page waits on no code.
      expect(await opening()).toEqual({ shown: true, scripts: [], panelLoading: false });
      // Opening still reads a fresh copy behind the loaded one.
      await expect.poll(() => reads).toEqual([ids[1], ids[1]]);

      await page.keyboard.press("Escape");
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
    });

    await test.step("row title, code and blank space toggle one in-flow pane without stealing control clicks or drafts", async () => {
      const row = page.locator(ROW).first();
      const title = row.locator("a[data-request-title]");
      const code = row.locator("[data-request-code]");
      await code.click();
      await expect(
        preview.getByRole("heading", { level: 2, name: (await title.textContent())!, exact: true }),
      ).toBeVisible();
      const other = page.locator(ROW).nth(1);
      await other.locator("a[data-request-title]").click();
      await expect(preview).toHaveAttribute("data-request-id", (await other.getAttribute("data-request-id"))!);
      await other.getByRole("checkbox").click();
      await expect(preview).toHaveAttribute("data-request-id", (await other.getAttribute("data-request-id"))!);
      await other.getByRole("checkbox").click();
      await code.click();
      await expect(preview).toHaveAttribute("data-request-id", (await row.getAttribute("data-request-id"))!);
      await other.getByRole("checkbox").click();
      await expect(preview).toHaveAttribute("data-request-id", (await row.getAttribute("data-request-id"))!);
      await other.getByRole("checkbox").click();
      const listBox = await row.boundingBox();
      const paneBox = await preview.boundingBox();
      expect(listBox).not.toBeNull();
      expect(paneBox).not.toBeNull();
      expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(paneBox!.x);
      await preview.getByRole("tab", { name: /^Conversation/ }).click();
      await preview
        .getByRole("combobox", { name: "Comment", exact: true })
        .fill("Keep this unsent draft while toggling the pane.");
      await preview.getByRole("tab", { name: "Activity", exact: true }).click();
      await expect(preview.getByRole("tabpanel", { name: "Activity", exact: true })).toBeVisible();
      await preview.getByRole("tab", { name: /^Conversation/ }).click();
      await expect(preview.getByRole("combobox", { name: "Comment", exact: true })).toHaveValue(
        "Keep this unsent draft while toggling the pane.",
      );
      await title.click();
      await expect(preview).toHaveCount(0);
      await expect(row).toBeFocused();
      await row.click({ position: { x: 2, y: 22 } });
      await preview.getByRole("tab", { name: /^Conversation/ }).click();
      await expect(preview.getByRole("combobox", { name: "Comment", exact: true })).toHaveValue(
        "Keep this unsent draft while toggling the pane.",
      );
      await row.getByRole("checkbox").click();
      await expect(row).toHaveAttribute("aria-selected", "true");
      await expect(preview).toBeVisible();
      await row.getByRole("checkbox").click();
      await code.click();
      await expect(preview).toHaveCount(0);
      await row.press("Space");
      await expect(preview).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(preview).toHaveCount(0);
      await expect(row).toBeFocused();
    });

    await test.step("short windows keep the header in place when keyboard focus reaches the comment action", async () => {
      // #273: the narrowest window the preview is offered in.
      await page.setViewportSize({ width: 1280, height: 600 });
      try {
        await page.locator(ROW).first().locator("a[data-request-title]").click();
        const header = preview.locator("[data-detail-title]");
        await expect(header).toBeVisible();
        const before = await header.boundingBox();
        const conversation = preview.getByRole("tab", { name: /^Conversation/ });
        await conversation.click();
        await expect(conversation).toHaveAttribute("aria-selected", "true");
        const input = preview.getByRole("combobox", { name: "Comment", exact: true });
        await input.fill("Unsent keyboard check");
        await input.press("Tab");
        await expect(preview.getByRole("button", { name: "Post comment", exact: true })).toBeFocused();
        const after = await header.boundingBox();
        expect(before).not.toBeNull();
        expect(after).not.toBeNull();
        expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
        await input.fill("");
        await preview.getByRole("button", { name: "Close preview", exact: true }).click();
      } finally {
        await page.setViewportSize({ width: 1440, height: 1000 });
      }
    });

    await test.step("Requests list: opening while the read ahead is in flight waits on it, one read", async () => {
      const row = page.locator(ROW).nth(4);
      const id = (await row.getAttribute("data-request-id"))!;
      const title = row.locator("a[data-request-title]");
      const undo = await slowReads(page, 1_500);
      try {
        reads.length = 0;
        const readAhead = page.waitForRequest((request) => request.url().includes(`/api/requests/${id}?`));
        await title.hover();
        await readAhead;
        await title.click();
        await expect(preview).toHaveAttribute("data-request-id", id);
        await expect(
          preview.getByRole("heading", { level: 2, name: (await title.textContent())!, exact: true }),
        ).toBeVisible({ timeout: 30_000 });
        expect(reads).toEqual([id]);
      } finally {
        await undo();
      }
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
    });

    await test.step("Requests list: holding J reads only the row it stops on", async () => {
      const rows = page.locator(ROW);
      await rows.first().focus();
      await page.mouse.move(5, 5);
      reads.length = 0;
      await holdJ(page, 3);
      const stoppedOn = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.requestId);
      expect(stoppedOn).toBeTruthy();
      // A row J passed would be read before the one it stopped on.
      await expect.poll(() => reads).toEqual([stoppedOn]);
    });

    await test.step("Inbox: resting on an item reads it before the preview opens, and J reads only where it stops", async () => {
      await openLive(page, "/inbox");
      const items = page.getByRole("region", { name: "For your information" }).locator("[data-inbox-item]");
      await expect(items).toHaveCount(TITLES.length);
      reads.length = 0;

      const open = items.nth(2).locator("[data-inbox-open]");
      const readAhead = page.waitForResponse((response) => READ.test(response.url()), { timeout: 60_000 });
      await open.hover();
      const read = READ.exec((await readAhead).url())![1];
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
      expect(reads).toEqual([read]);

      await watchForSkeleton(page);
      const opening = await watchOpening(page);
      await open.click();
      await expect(preview).toHaveAttribute("data-request-id", read);
      await expect(preview.getByRole("heading", { level: 2, name: /^Preview ahead / })).toBeVisible();
      expect(await sawSkeleton(page)).toBe(false);
      expect(await opening()).toEqual({ shown: true, scripts: [], panelLoading: false });

      const slotBox = await page.locator("[data-inbox-preview]").boundingBox();
      const paneBox = await preview.boundingBox();
      expect(slotBox).not.toBeNull();
      expect(paneBox).not.toBeNull();
      expect(Math.abs(paneBox!.y - slotBox!.y)).toBeLessThan(1);
      expect(Math.abs(paneBox!.height - slotBox!.height)).toBeLessThan(1);
      await open.click();
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);

      await items.first().locator("[data-inbox-open]").focus();
      await page.mouse.move(5, 5);
      reads.length = 0;
      await holdJ(page, 3);
      await expect.poll(() => reads.length).toBe(1);
      // The item focus stopped on is the one read (an item J passed would be read first): opening it shows that Request.
      await page.keyboard.press("Enter");
      await expect(preview).toHaveAttribute("data-request-id", reads[0]);
    });

    await test.step("Inbox: Enter before the rest delay reads the Request once", async () => {
      // A fresh page: nothing is in the preview's memory. (Items opened above are read, so they have left the list.)
      await openLive(page, "/inbox");
      const item = page.getByRole("region", { name: "For your information" }).locator("[data-inbox-item]").last();
      await expect(item).toBeVisible();
      reads.length = 0;
      await item.locator("[data-inbox-open]").focus();
      await page.keyboard.press("Enter");
      await expect(preview.getByRole("heading", { level: 2, name: /^Preview ahead / })).toBeVisible();
      // Both reads would start on the same 80 ms rest, so a second one is under way before the first is shown.
      expect(reads).toEqual([await preview.getAttribute("data-request-id")]);
    });

    // #284: where the Inbox opens a Request's own page (no preview), the pointer resting on an item loads that page
    // ahead, as keyboard focus does: the page, not the preview's read.
    await productionBuildStep(
      "Inbox, narrower window with a mouse: resting on an item loads its Request's page ahead",
      "`next dev` reads no page ahead",
      async () => {
        await page.setViewportSize({ width: 1024, height: 900 });
        await openLive(page, "/inbox");
        const item = page.getByRole("region", { name: "For your information" }).locator("[data-inbox-item]").first();
        await expect(item).toBeVisible();
        // What the Inbox reads ahead by itself, once loaded and idle (the pages of the items on screen), is done first.
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
        const href = (await item.getAttribute("data-request-href"))!;
        const pageReads: string[] = [];
        page.on("request", (request) => {
          if (new URL(request.url()).pathname === href && request.headers()["rsc"] === "1")
            pageReads.push(request.url());
        });
        reads.length = 0;
        await page.waitForTimeout(NO_READ_WINDOW_MS);
        expect(pageReads).toEqual([]);
        await item.hover();
        await expect.poll(() => pageReads.length).toBeGreaterThan(0);
        expect(reads).toEqual([]);
        await page.setViewportSize({ width: 1440, height: 1000 });
      },
    );

    await test.step("a narrow window does not load ahead", async () => {
      await page.setViewportSize({ width: 700, height: 1000 });
      await openLive(page, "/");
      const rows = page.locator(ROW);
      await expect(rows).toHaveCount(TITLES.length);
      reads.length = 0;
      await rows.nth(1).locator("a[data-request-title]").hover();
      await page.waitForTimeout(NO_READ_WINDOW_MS);
      await rows.nth(2).focus();
      await page.waitForTimeout(NO_READ_WINDOW_MS);
      expect(reads).toEqual([]);
    });

    await test.step("a touch screen does not load ahead", async () => {
      const context = await browser.newContext({
        viewport: { width: 1024, height: 900 },
        hasTouch: true,
        isMobile: true,
      });
      try {
        const touch = await context.newPage();
        await signInTestUser(touch, user, orgId);
        const touchReads = recordReads(touch);
        await openLive(touch, "/");
        expect(await touch.evaluate(() => window.matchMedia("(pointer: fine)").matches)).toBe(false);
        const rows = touch.locator(ROW);
        await expect(rows).toHaveCount(TITLES.length);
        await rows.nth(3).focus();
        await touch.waitForTimeout(NO_READ_WINDOW_MS);
        expect(touchReads).toEqual([]);
      } finally {
        await context.close();
      }
    });
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
