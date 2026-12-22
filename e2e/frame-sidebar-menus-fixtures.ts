import { expect, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";

import { NAVIGATION_WIDTH } from "../src/components/shell/sidebar-motion";
import type { TestUser } from "./helpers/test-user";

// A workspace name of an everyday length: at 1024 the trail gives it up before the long Project below (#696).
export const WORKSPACE = `Northwind Walk ${String(Date.now()).slice(-4)}`;
export const OTHER_WORKSPACE = `Lane E2E Frame Other ${Date.now()}`;
export const LONG_PROJECT = "Checkout and payments redesign for returning customers";

export const sidebar = (page: Page) => page.getByRole("complementary", { name: "Workspace sidebar" });
export const accountButton = (page: Page) => page.getByRole("button", { name: /^Account menu,/ });
// The one on screen: just after a load its streamed copy can still be in the page, hidden.
export const row = (page: Page, id: string) =>
  page.locator(`[role=row][data-request-id="${id}"]`).filter({ visible: true });
const preview = (page: Page) => page.getByRole("region", { name: "Request preview" });

/** The Request the list's preview shows, or null where there is none (#636: it shows from arrival where it fits). */
export const previewedId = async (page: Page) =>
  (await preview(page).count()) ? preview(page).getAttribute("data-request-id") : null;

/** Nothing under the press reacted: no page change, the preview where it was (`previewed`), no picker, menu or dialog. */
export async function expectNothingOpened(page: Page, path: string, previewed: string | null) {
  await page.waitForTimeout(800);
  expect(new URL(page.url()).pathname).toBe(path);
  expect(await previewedId(page)).toBe(previewed);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

/**
 * A112: the account row shows the whole name beside the arrow, Search and New Request, with no tip, at 1440 and
 * 1024 and in the 768 hover peek, which opens at the expanded sidebar's width.
 */
export async function expectWholeName(page: Page, fullName: string, testInfo: TestInfo, who: string) {
  for (const width of [1440, 1024, 768]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 768) {
      await page.getByRole("button", { name: "Expand sidebar" }).filter({ visible: true }).first().hover();
      await expect(page.locator("#lane-sidebar")).toHaveAttribute("data-peeking", "true");
      const panel = page.locator("[data-sidebar-panel]");
      await expect.poll(async () => (await panel.boundingBox())?.x).toBe(0);
      expect((await panel.boundingBox())!.width, "the peek opens as wide as the expanded sidebar").toBe(
        NAVIGATION_WIDTH,
      );
    }
    const name = accountButton(page).getByText(fullName, { exact: true });
    await expect(name).toBeVisible();
    expect(
      await name.evaluate((node) => node.scrollWidth - node.clientWidth),
      `${fullName} at ${width}`,
    ).toBeLessThanOrEqual(0);
    await expect(sidebar(page).getByRole("button", { name: "Search workspace", exact: true })).toBeVisible();
    await expect(sidebar(page).getByRole("link", { name: "New Request", exact: true }).first()).toBeVisible();
    await name.hover();
    await page.waitForTimeout(600);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`A112-account-row-${who}-${width}.png`),
      clip: { x: 0, y: 0, width: 300, height: 80 },
    });
    await page.mouse.move(width - 40, 600);
    if (width === 768) await expect(page.locator("#lane-sidebar")).not.toHaveAttribute("data-peeking", /.*/);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** The composer's idle preload marks a hydrated page, so its buttons answer presses. */
export const hydrated = (page: Page) =>
  expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 90_000 });

export type FrameWalk = {
  page: Page;
  context: BrowserContext;
  browser: Browser;
  testInfo: TestInfo;
  admin: TestUser;
  member: TestUser | undefined;
  orgId: string;
  otherOrgId: string;
  request: { id: string };
  other: { id: string };
  title: Locator;
};
