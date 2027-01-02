import { expect, type Locator, type Page } from "@playwright/test";
import { hydrated } from "./role-workspace";

const strip = (page: Page) => page.locator('[data-slot="page-strip"]');

/** The bar's More actions button (#718): the one shown at this width (a narrow bar draws its own, with what it folds). */
export function moreActions(page: Page, scope: Locator = strip(page)) {
  return scope.getByRole("button", { name: "More actions", exact: true });
}

/**
 * #718 (spec #715): Copy link, Copy code, Open full page, Edit Request and Delete Request are in the bar's More actions
 * at every width. Opens it and chooses `name`.
 */
export async function chooseMoreAction(page: Page, name: string, scope?: Locator) {
  const more = moreActions(page, scope);
  await hydrated(more);
  await more.click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

/** What the bar's More actions offers, in order, read by opening it and closing it again. */
export async function moreActionNames(page: Page, scope?: Locator) {
  const more = moreActions(page, scope);
  await hydrated(more);
  await more.click();
  const menu = page.getByRole("menu", { name: "More actions", exact: true });
  await expect(menu).toBeVisible();
  const names = (await menu.getByRole("menuitem").allInnerTexts()).map((name) => name.trim());
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  return names;
}
