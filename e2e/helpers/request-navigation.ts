import { expect, type Page } from "@playwright/test";
import { runPaletteCommand } from "./command-palette";

export const navigationSurfaces = [
  { width: 1440, colorScheme: "light" },
  { width: 1440, colorScheme: "dark" },
  { width: 390, colorScheme: "light" },
  { width: 390, colorScheme: "dark" },
] as const;
export type NavigationRequest = { id: string; title: string; code: string };
export type NavigationFixture = {
  filter: string;
  requests: NavigationRequest[];
  project: { id: string; name: string };
};
export type Capture = (name: string) => Promise<void>;
const rows = (page: Page) => page.locator('[role="row"][data-request-id]:visible');
export const requestRow = (page: Page, id: string) =>
  rows(page).filter({ has: page.locator(`a[href^="/requests/${id}"]`) });
const showMore = (page: Page) =>
  page.locator("[data-request-grid]").getByRole("button", { name: "Show more", exact: true });
export const search = (page: Page) => page.getByRole("combobox", { name: "Search workspace", exact: true });

export async function openNavigation(page: Page) {
  const open = page.getByRole("button", { name: "Open navigation", exact: true });
  if (await open.isVisible()) await open.click();
  const expand = page.getByRole("button", { name: "Expand sidebar", exact: true });
  if (await expand.isVisible()) {
    await expand.click();
    // The peek may put focus on its first control on the next frame (use-sidebar-peek.ts); let that frame pass before
    // focusing a link in it, as a person's next key would.
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
  }
  const navigation = page.getByRole("navigation", { name: "Primary navigation", exact: true });
  await expect(navigation).toBeVisible();
  return navigation;
}

export async function chooseSidebarProject(page: Page, name: string) {
  const link = (await openNavigation(page)).getByRole("link", { name, exact: true });
  const peek = page.locator("#lane-sidebar[data-peeking]");
  const peeked = (await peek.count()) > 0;
  // Chosen by keyboard, so the pointer leaves the expand control it opened the peek with. Left on it, the control drawn
  // again under it as the list changes reopens the peek on hover, and a press beside an open peek only closes it (A15).
  if (peeked) {
    const size = page.viewportSize()!;
    await page.mouse.move(size.width - 2, size.height - 2);
  }
  await link.focus();
  await expect(link).toBeFocused();
  await link.press("Enter");
  if (peeked) await expect(peek).toHaveCount(0);
}

async function setDisplay(page: Page) {
  await page.getByRole("button", { name: "Display", exact: true }).click();
  for (const [label, value] of [
    ["Group by", "No grouping"],
    ["Order by", "Title A–Z"],
  ]) {
    await page.getByRole("combobox", { name: label, exact: true }).click();
    await page.getByRole("option", { name: value, exact: true }).click();
    // A closing option list still owns Escape until it has gone, as a person's next key would find.
    await expect(page.getByRole("listbox")).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  // Nothing after this clicks outside the popover any more (the page-size picker went with #272), so it must close here.
  await expect(page.getByRole("dialog", { name: "Display Requests", exact: true })).toBeHidden();
}

export async function expectKeptControls(page: Page, fixture: NavigationFixture) {
  await page.getByRole("button", { name: "Filter by title", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Filter by title", exact: true })).toHaveValue(fixture.filter);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("searchbox", { name: "Filter by title", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Display", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Group by", exact: true })).toContainText("No grouping");
  await expect(page.getByRole("combobox", { name: "Order by", exact: true })).toContainText("Title A–Z");
  await page.keyboard.press("Escape");
  // The exiting popup still owns shortcuts until its actual close completes.
  await expect(page.getByRole("dialog", { name: "Display Requests", exact: true })).toBeHidden();
}

/** Requires at least 26 actual saved Requests; no private state injection. Ungrouped, the list shows its first 25 and one Show more (A212). */
export async function prepareNavigationList(page: Page, fixture: NavigationFixture) {
  expect(fixture.requests.length).toBeGreaterThan(25);
  await page.goto("/?project=none");
  await expect(rows(page).first()).toBeVisible();
  await page.getByRole("button", { name: "Filter by title", exact: true }).click();
  await page.getByRole("searchbox", { name: "Filter by title", exact: true }).fill(fixture.filter);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("searchbox", { name: "Filter by title", exact: true })).toBeHidden();
  await setDisplay(page);
  await expect(rows(page)).toHaveCount(25);
  await expect(showMore(page)).toHaveCount(1);
  return rows(page).evaluateAll((elements) => elements.map((element) => element.getAttribute("data-request-id")));
}

/** Show more under the ungrouped list brings in the 26th Request and has nothing more to show. */
export async function showMoreRequests(page: Page, fixture: NavigationFixture, press = false) {
  if (press) await showMore(page).press("Enter");
  else await showMore(page).click();
  await expect(rows(page)).toHaveCount(fixture.requests.length);
  await expect(showMore(page)).toHaveCount(0);
}

export async function verifyProjectReselection(page: Page, fixture: NavigationFixture, capture: Capture) {
  const firstPage = await prepareNavigationList(page, fixture);
  const historyLength = await page.evaluate(() => history.length);
  for (const source of ["sidebar", "palette"] as const) {
    await showMoreRequests(page, fixture, true);
    if (source === "sidebar") await chooseSidebarProject(page, "No Project");
    else await runPaletteCommand(page, "No Project", "Project", "Control+k");
    // Reselecting the Project puts the list back to its first 25.
    await expect(showMore(page)).toHaveCount(1);
    await expect
      .poll(() =>
        rows(page).evaluateAll((elements) => elements.map((element) => element.getAttribute("data-request-id"))),
      )
      .toEqual(firstPage);
    await expectKeptControls(page, fixture);
    await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("project") === "none");
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    await capture(`${source}-reselected`);
  }
}

export async function verifyDetailHistoryAndSearch(page: Page, fixture: NavigationFixture, capture: Capture) {
  await prepareNavigationList(page, fixture);
  await showMoreRequests(page, fixture);
  // The last of the first 25: detail's next Request is the one Show more brought in.
  const row = rows(page).nth(24);
  const id = (await row.getAttribute("data-request-id"))!;
  const listUrl = page.url();
  const historyLength = await page.evaluate(() => history.length);
  await row.focus();
  await row.press("Enter");
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${id}`);
  await expect(page.locator("#request-title")).toBeFocused();
  expect(await page.evaluate(() => history.length)).toBe(historyLength + 1);
  // The same sequence exists on phones, where its buttons are visually folded.
  const next = page.locator('[data-detail-sequence="next"]');
  const nextHref = await next.getAttribute("data-href");
  expect(nextHref).toBeTruthy();
  await page.keyboard.press("j");
  await expect(page).toHaveURL(new URL(nextHref!, page.url()).href);
  await expect(page.locator("#request-title")).toBeFocused();
  await page.keyboard.press("k");
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${id}`);
  await expect(page.locator("#request-title")).toBeFocused();
  expect(await page.evaluate(() => history.length)).toBe(historyLength + 1);
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(requestRow(page, id)).toBeFocused();
  // Back keeps how far the list was shown.
  await expect(rows(page)).toHaveCount(fixture.requests.length);
  await expectKeptControls(page, fixture);
  await page.goForward();
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${id}`);
  await expect(page.locator("#request-title")).toBeVisible();
  await page.goBack();
  await expect(requestRow(page, id)).toBeFocused();

  const target = fixture.requests.find((request) => request.id !== id)!;
  await runPaletteCommand(page, "Search workspace");
  await expect(search(page)).toBeFocused();
  await search(page).fill(target.code);
  await search(page).press("Enter");
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${target.id}`);
  await expect(page.locator("#request-title")).toContainText(target.title);
  await expect(page.locator("#request-title")).toBeFocused();
  // #635: with no list sequence, the stepper steps through the list's default order (folded into More actions on phones).
  await expect(page.locator("[data-detail-sequence-group]")).toHaveCount(1);
  await capture("search-arrival");
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expectKeptControls(page, fixture);
}
