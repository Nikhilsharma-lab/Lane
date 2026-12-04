import { expect, type Locator, type Page } from "@playwright/test";
import { runPaletteCommand } from "./command-palette";
import {
  chooseSidebarProject,
  expectKeptControls,
  openNavigation,
  prepareNavigationList,
  search,
  showMoreRequests,
  type Capture,
  type NavigationFixture,
} from "./request-navigation";

/** Every list row, shown or behind a phone drawer that makes the page inert. */
const listRows = (page: Page) => page.locator('[data-request-grid] [role="row"][data-request-id]');

/** Real new tabs/windows: neither dispatchEvent nor window.open stands in for a link click. */
async function nativeClicks(page: Page, link: Locator, target: (url: URL) => boolean, kept: () => Promise<void>) {
  const modifier = await page.evaluate(() => (/Mac/i.test(navigator.platform) ? "Meta" : "Control"));
  for (const click of [{ modifiers: [modifier] }, { modifiers: ["Shift"] }, { button: "middle" }] as const) {
    await link.focus();
    const originalUrl = page.url();
    const historyLength = await page.evaluate(() => history.length);
    const opened = page.context().waitForEvent("page");
    await link.click(click.button ? { button: click.button } : { modifiers: [...click.modifiers] });
    const child = await opened;
    try {
      await expect(child).toHaveURL(target);
    } finally {
      await child.close();
    }
    await page.bringToFront();
    await expect(page).toHaveURL(originalUrl);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    await expect(link).toBeFocused();
    await kept();
  }
}

export async function verifyNativeNavigation(page: Page, fixture: NavigationFixture, capture: Capture) {
  await prepareNavigationList(page, fixture);
  await showMoreRequests(page, fixture);
  const navigation = await openNavigation(page);
  const project = navigation.getByRole("link", { name: fixture.project.name, exact: true });
  await nativeClicks(
    page,
    project,
    (url) => url.pathname === "/" && url.searchParams.get("project") === fixture.project.id,
    async () => {
      await expect(navigation).toBeVisible();
      // The page beneath a phone drawer is inert, but how far its list was shown stays intact.
      await expect(listRows(page)).toHaveCount(fixture.requests.length);
    },
  );
  const close = page.getByRole("button", { name: "Close sidebar", exact: true });
  if (await close.isVisible()) await close.click();
  await runPaletteCommand(page, "Search workspace");
  const target = fixture.requests[0];
  await search(page).fill(target.title);
  await search(page).press("Enter");
  const matches = page.getByRole("listbox", { name: "Search matches", exact: true });
  const option = matches.getByRole("option").filter({ hasText: target.title });
  await expect(option).toHaveCount(1);
  await option.click();
  const open = page.getByRole("link", { name: "Open Request", exact: true }).filter({ visible: true });
  await nativeClicks(
    page,
    open,
    (url) => url.pathname === `/requests/${target.id}`,
    async () => {
      await expect(open).toBeVisible();
      // The phone preview modal hides this retained list from accessibility.
      await expect(page.locator('[role="listbox"][aria-label="Search matches"]')).toBeAttached();
    },
  );
  await capture("native-search-preserved");
  await open.press("Enter");
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${target.id}`);
  await expect(page.locator("#request-title")).toBeFocused();
  await expect(page.getByRole("dialog", { name: "Result preview", exact: true })).toBeHidden();

  await verifySearchProjectReturn(page, fixture, capture);
}

/** A newer sidebar choice must survive an incoming Project list render. */
export async function verifySearchProjectReturn(page: Page, fixture: NavigationFixture, capture: Capture) {
  await runPaletteCommand(page, "Search workspace");
  await search(page).fill(fixture.project.name);
  await search(page).press("Enter");
  const matches = page.getByRole("listbox", { name: "Search matches", exact: true });
  await expect(matches.getByRole("option", { name: `${fixture.project.name}, Project`, exact: true })).toBeVisible();
  await search(page).press("ArrowDown");
  await expect(matches).toBeFocused();
  await matches.press("Control+Enter");
  await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("project") === fixture.project.id);
  await expect(search(page)).toBeHidden();
  await capture("search-project-arrival");
  await chooseSidebarProject(page, "No Project");
  await expectKeptControls(page, fixture);
  await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("project") === "none");
  await capture("newer-sidebar-project-kept");
}
