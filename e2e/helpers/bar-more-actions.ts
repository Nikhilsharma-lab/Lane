import type { Locator, Page } from "@playwright/test";
import { expect } from "./test";

/** The bar of the Request page or the preview: the first page strip on the page. */
export const requestBar = (page: Page) => page.locator('[data-slot="page-strip"]').first();

/** The bar's More actions button (#718: one menu at every width). */
export const moreActionsButton = (page: Page, bar: Locator = requestBar(page)) =>
  bar.getByRole("button", { name: "More actions", exact: true });

/**
 * #718 (spec #715): Copy link, Copy code, Open full page, Edit Request and Delete Request are in the bar's More actions
 * at every width, so a spec opens the menu and chooses the item. Returns the More actions button, where a dialog the
 * item opened hands focus back.
 */
export async function chooseBarAction(page: Page, name: string, bar: Locator = requestBar(page)) {
  const more = moreActionsButton(page, bar);
  await more.click();
  const item = page.getByRole("menu", { name: "More actions" }).getByRole("menuitem", { name, exact: true });
  await expect(item).toBeVisible();
  await item.click();
  return more;
}

/** The labels More actions lists, in order; the menu is closed again after. */
export async function barActionLabels(page: Page, bar: Locator = requestBar(page)) {
  await moreActionsButton(page, bar).click();
  const menu = page.getByRole("menu", { name: "More actions" });
  await expect(menu).toBeVisible();
  const labels = (await menu.getByRole("menuitem").allTextContents()).map((label) => label.trim());
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  return labels;
}
