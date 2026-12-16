import { expect, test } from "./helpers/test";
import { cleanupTestWorkspace, seedPreviewFixtures } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, signInTestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { productionBuildStep } from "./helpers/production-build";
import {
  holdJ,
  NO_READ_WINDOW_MS,
  openLive,
  READ,
  recordReads,
  ROW,
  sawSkeleton,
  slowReads,
  watchForSkeleton,
  watchOpening,
} from "./request-preview-load-ahead-fixtures";

/**
 * #258 (speed fix 2): resting on a row, or keyboard focus stopping on one, reads its Request into the
 * preview's memory before the preview shows it, so it shows the Request at once. Only where the
 * list is wide enough for the preview (#636; the Inbox: 1280px and wider with a mouse), and only the row a held J
 * stops on, though the list's preview follows J. A read ahead
 * and the preview's open share one read: a Request is never read twice at once.
 */

const TITLES = [
  "Preview ahead one",
  "Preview ahead two",
  "Preview ahead three",
  "Preview ahead four",
  "Preview ahead five",
];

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
    const ids: string[] = [];
    const preview = page.getByRole("region", { name: "Request preview" });

    await test.step("Requests list: the first Request shows on arrival, its neighbour is read ahead, and a rested row shows at once", async () => {
      await openLive(page, "/");
      const rows = page.locator(ROW);
      await expect(rows).toHaveCount(TITLES.length);
      ids.push(
        ...(await rows.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).dataset.requestId!),
        )),
      );
      // #636: focus drives the preview, so the first Request shows with no click, and J's next stop is read ahead.
      await expect(preview).toHaveAttribute("data-request-id", ids[0]);
      await expect.poll(() => reads.includes(ids[0]) && reads.includes(ids[1])).toBe(true);

      const title = rows.nth(3).locator("a[data-request-title]");
      const readAhead = page.waitForResponse((response) => response.url().includes(`/api/requests/${ids[3]}?`), {
        timeout: 60_000,
      });
      await title.hover();
      await readAhead;
      await expect(preview).toHaveAttribute("data-request-id", ids[0]);
      const readsOf = (id: string) => reads.filter((read) => read === id).length;
      expect(readsOf(ids[3])).toBe(1);

      // Resting again while the copy is fresh reads nothing more.
      await page.mouse.move(5, 5);
      await title.hover();
      await page.waitForTimeout(NO_READ_WINDOW_MS);
      expect(readsOf(ids[3])).toBe(1);

      await watchForSkeleton(page);
      const opening = await watchOpening(page);
      await title.click();
      await expect(preview).toHaveAttribute("data-request-id", ids[3]);
      await expect(
        preview.getByRole("heading", { level: 2, name: (await title.textContent())!, exact: true }),
      ).toBeVisible();
      expect(await sawSkeleton(page)).toBe(false);
      expect(await opening()).toEqual({ shown: true, scripts: [], panelLoading: false });
      // Showing it still reads a fresh copy behind the loaded one, once it rests.
      await expect.poll(() => readsOf(ids[3])).toBe(2);
    });

    await test.step("row title, code and blank space preview without stealing control clicks or drafts", async () => {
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
      // A checkbox checks; it never moves the preview.
      await code.click();
      await expect(preview).toHaveAttribute("data-request-id", (await row.getAttribute("data-request-id"))!);
      await other.hover();
      await other.getByRole("checkbox").click();
      await expect(other).toHaveAttribute("aria-selected", "true");
      await expect(preview).toHaveAttribute("data-request-id", (await row.getAttribute("data-request-id"))!);
      await other.getByRole("checkbox").click();
      const listBox = await row.boundingBox();
      const paneBox = await preview.boundingBox();
      expect(listBox).not.toBeNull();
      expect(paneBox).not.toBeNull();
      expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(paneBox!.x);
      // #635: one reading column; the Activity sits in it beside the comment box.
      await preview
        .getByRole("combobox", { name: "Comment", exact: true })
        .fill("Keep this unsent draft while the preview moves.");
      await expect(preview.getByRole("region", { name: "Activity", exact: true })).toBeAttached();
      await other.locator("a[data-request-title]").click();
      await expect(preview).toHaveAttribute("data-request-id", (await other.getAttribute("data-request-id"))!);
      await row.click({ position: { x: 2, y: 22 } });
      await expect(preview).toHaveAttribute("data-request-id", (await row.getAttribute("data-request-id"))!);
      await expect(preview.getByRole("combobox", { name: "Comment", exact: true })).toHaveValue(
        "Keep this unsent draft while the preview moves.",
      );
      // #636: Space folds the preview and brings it back; the draft stays.
      await row.focus();
      await row.press("Space");
      await expect(preview).toHaveCount(0);
      await expect(row).toBeFocused();
      await row.press("Space");
      await expect(preview.getByRole("combobox", { name: "Comment", exact: true })).toHaveValue(
        "Keep this unsent draft while the preview moves.",
      );
      await preview.getByRole("combobox", { name: "Comment", exact: true }).fill("");
    });

    await test.step("short windows keep the header in place when keyboard focus reaches the comment action", async () => {
      // #273: a short window, with all three panes (#636).
      await page.setViewportSize({ width: 1280, height: 600 });
      try {
        await page.locator(ROW).first().locator("a[data-request-title]").click();
        const header = preview.locator("[data-detail-title]");
        await expect(header).toBeVisible();
        // #635: the comment box is further down the one reading column; once it has focus, Tab moves nothing.
        const input = preview.getByRole("combobox", { name: "Comment", exact: true });
        await input.fill("Unsent keyboard check");
        const before = await header.boundingBox();
        await input.press("Tab");
        await expect(preview.getByRole("button", { name: "Post comment", exact: true })).toBeFocused();
        const after = await header.boundingBox();
        expect(before).not.toBeNull();
        expect(after).not.toBeNull();
        expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
        await input.fill("");
      } finally {
        await page.setViewportSize({ width: 1440, height: 1000 });
      }
    });

    await test.step("Requests list: showing a row while its read ahead is in flight waits on it, one read", async () => {
      const row = page.locator(ROW).nth(4);
      const id = (await row.getAttribute("data-request-id"))!;
      const title = row.locator("a[data-request-title]");
      // A fresh page, so nothing of it is in the preview's memory, its neighbour's read ahead included.
      await openLive(page, "/");
      await expect(preview).toHaveAttribute("data-request-id", ids[0]);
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
        expect(reads.filter((read) => read === id)).toEqual([id]);
      } finally {
        await undo();
      }
    });

    await test.step("Requests list: holding J reads only the row it stops on", async () => {
      const rows = page.locator(ROW);
      await rows.first().focus();
      await page.mouse.move(5, 5);
      // Past the neighbours' read ahead for the row J starts on.
      await page.waitForTimeout(NO_READ_WINDOW_MS);
      reads.length = 0;
      await holdJ(page, 4);
      const stoppedOn = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.requestId);
      expect(stoppedOn).toBeTruthy();
      // The preview follows J, but reads behind a stored copy only where it rests; the rows J passed are read never.
      await page.waitForTimeout(NO_READ_WINDOW_MS);
      // Its own neighbour before it is read ahead once it rests, so the rows before that one count.
      const passed = ids.slice(1, ids.indexOf(stoppedOn!) - 1);
      expect(passed.length).toBeGreaterThan(0);
      expect(reads.filter((read) => passed.includes(read))).toEqual([]);
      expect(reads).toContain(stoppedOn);
      await page.mouse.move(5, 5);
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

    // #636: at 600px the list stands alone (its area is 680px or narrower), and nothing is read ahead.
    await test.step("a list too narrow for the preview does not load ahead", async () => {
      await page.setViewportSize({ width: 600, height: 1000 });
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

    // #636: the list's 1280px fine-pointer gate is gone. A touch screen as wide as 1024px has the preview beside the
    // list, which reads what it shows and no row a finger passes over.
    await test.step("a touch screen has the preview, and nothing is read for a row it doesn't show", async () => {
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
        const shown = touch.getByRole("region", { name: "Request preview" });
        await expect(shown).toHaveAttribute("data-request-id", ids[0]);
        await touch.waitForTimeout(NO_READ_WINDOW_MS);
        // What it shows and the next Request are read; the last row, which it doesn't show, is not.
        expect(touchReads).not.toContain(ids[4]);
        await rows.nth(4).locator("a[data-request-title]").tap();
        await expect(shown).toHaveAttribute("data-request-id", ids[4]);
      } finally {
        await context.close();
      }
    });
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
