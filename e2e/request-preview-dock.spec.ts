import { expect, test } from "./helpers/test";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { settled } from "./helpers/settled";
import { streamedIn } from "./helpers/streamed";
import { ROW, TITLES, besideList, column, listWidth, seed, shot } from "./request-preview-beside-list-fixtures";

/** The list's area from which the panel docks (PANEL_DOCKS_FROM in list-panes.ts). */
const DOCKS_FROM = 1141;

/**
 * Spec #715 (#691, #720): on the Requests list the side panel docks beside the preview only where the preview's
 * reading column keeps 420px, a list area of at least 1141px (list-panes.ts). 1440 docks with room to spare; 1366 and
 * 1280 open the panel in the popup with the preview kept; a folded sidebar at 1280 gives the list the area to dock.
 * It replaced the 2026-12-16 clause (the list's area "more than 680px beside it"), which docked at 1280 with a 283px
 * column.
 */
test("the side panel docks beside the preview where its column keeps 420px (#720)", async ({ page }, info) => {
  test.setTimeout(240_000);
  let owner: TestUser | undefined;
  try {
    owner = await createTestUser("preview-dock");
    await page.setViewportSize({ width: 1440, height: 900 });
    const orgId = await provisionAndSignIn(page, owner, { name: "Beside Owner", workspaceName: "Preview dock" });
    const ids = await seed(orgId, owner.id);
    await page.goto("/");
    await streamedIn(page);
    await expect(page.locator(ROW)).toHaveCount(TITLES.length);
    const preview = page.getByRole("region", { name: "Request preview" });
    const panel = preview.getByRole("complementary", { name: "Details", exact: true });
    const row = (index: number) => page.locator(`${ROW}[data-request-id="${ids[index]}"]`).filter({ visible: true });
    await settled(preview);

    await test.step("the panel docks only where the preview's column keeps 420px", async () => {
      // 1440: the list's area is past 1141px, so the panel docks and the preview's column keeps more than 420px.
      await page.setViewportSize({ width: 1440, height: 900 });
      const area = await listWidth(page);
      expect(area).toBeGreaterThanOrEqual(DOCKS_FROM + 20);
      await expect(panel).toBeVisible();
      await settled(preview);
      expect(await column(preview)).toBeGreaterThanOrEqual(440);
      await besideList(page, preview);
      await besideList(page, panel);
      // At the rule's own point the column is exactly the floor (the preview's padding is what the rule counts), and
      // one pixel narrower the panel opens in the popup.
      await page.setViewportSize({ width: 1440 - (area - DOCKS_FROM), height: 900 });
      expect(await listWidth(page)).toBe(DOCKS_FROM);
      await expect(panel).toBeVisible();
      await settled(preview);
      expect(await column(preview)).toBe(420);
      await page.setViewportSize({ width: 1440 - (area - DOCKS_FROM) - 1, height: 900 });
      await expect(panel).toHaveCount(0);
      // 1366, 1280, 1256, 1080 and 1079: docked, the column would fall under 420px (283px at 1280 before #720), so the
      // panel opens in the popup and the preview stays at its full width. Below 1080 the window rule says the same.
      for (const width of [1366, 1280, 1256, 1080, 1079]) {
        await page.setViewportSize({ width, height: 900 });
        if (width >= 1080) expect(await listWidth(page)).toBeLessThan(DOCKS_FROM);
        await expect(panel).toHaveCount(0);
        await settled(preview);
        await besideList(page, preview);
        const show = preview.getByRole("button", { name: "Show details" });
        await expect(show).toHaveAttribute("aria-haspopup", "dialog");
        await show.click();
        const dialog = page.getByRole("dialog", { name: "Details" });
        await expect(dialog).toContainText("Beside Owner");
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        // ] from the row opens the same popup.
        await row(0).focus();
        await page.keyboard.press("]");
        await expect(dialog).toBeVisible();
        if (width === 1280) await shot(page, info, "triage-1280-popup");
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
      }
      // 1280 with the sidebar folded: the list's area passes 1141px, so the panel docks again.
      await page.setViewportSize({ width: 1280, height: 900 });
      await row(0).focus();
      await page.keyboard.press("BracketLeft");
      await expect.poll(() => listWidth(page)).toBeGreaterThanOrEqual(DOCKS_FROM);
      await expect(panel).toBeVisible();
      expect(await column(preview)).toBeGreaterThanOrEqual(420);
      await shot(page, info, "triage-1280-sidebar-folded");
      await row(0).focus();
      await page.keyboard.press("BracketLeft");
      await expect.poll(() => listWidth(page)).toBeLessThan(DOCKS_FROM);
      await expect(panel).toHaveCount(0);
      await page.setViewportSize({ width: 1080, height: 900 });
      await shot(page, info, "triage-1080");
      // Back at a wide window the panel docks again, with its fold as it was.
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(panel).toBeVisible();
      await expect(page.getByRole("dialog", { name: "Details" })).toHaveCount(0);
    });
  } finally {
    if (owner) {
      await cleanupTestWorkspace(owner.id);
      await deleteTestUser(owner.id);
    }
  }
});
