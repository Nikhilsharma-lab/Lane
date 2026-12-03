import { expect, type APIResponse, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { commandPalette, runPaletteCommand } from "./command-palette";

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
type Capture = (name: string) => Promise<void>;
const rows = (page: Page) => page.locator('[role="row"][data-request-id]:visible');
const requestRow = (page: Page, id: string) => rows(page).filter({ has: page.locator(`a[href^="/requests/${id}"]`) });
const showMore = (page: Page) =>
  page.locator("[data-request-grid]").getByRole("button", { name: "Show more", exact: true });
/** Every list row, shown or behind a phone drawer that makes the page inert. */
const listRows = (page: Page) => page.locator('[data-request-grid] [role="row"][data-request-id]');
const search = (page: Page) => page.getByRole("combobox", { name: "Search workspace", exact: true });
function isProjectCreate(request: Request, name: string, orgId: string) {
  if (request.method() !== "POST" || !request.headers()["next-action"]) return false;
  try {
    const args: unknown = JSON.parse(request.postData() ?? "null");
    return Array.isArray(args) && args.length === 2 && args[0]?.name === name && args[1]?.orgId === orgId;
  } catch {
    return false;
  }
}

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

export async function createNavigationProject(
  page: Page,
  name: string,
  orgId?: string,
  confirmed?: (project: { id: string; name: string }) => Promise<void>,
) {
  await page.goto("/");
  await openNavigation(page);
  await page.getByRole("button", { name: "New Project", exact: true }).click();
  await page.getByRole("textbox", { name: "Project name", exact: true }).fill(name);
  const hold = orgId ? await holdResponse(page, (request) => isProjectCreate(request, name, orgId)) : undefined;
  try {
    await page.getByRole("button", { name: "Create Project", exact: true }).press("Enter");
    if (hold) {
      const body = await hold.received();
      expect(body).toContain('"success":true');
      expect(body).toContain('"project":');
      await chooseSidebarProject(page, "No Project");
      await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("project") === "none");
      await runPaletteCommand(page, "Search workspace");
      await search(page).fill("Keep this newer search focused");
      await expect(search(page)).toBeFocused();
      await hold.deliver();
    }
    const link = page
      .getByRole("navigation", { name: "Primary navigation", exact: true })
      .getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    const id = new URL((await link.getAttribute("href"))!, page.url()).searchParams.get("project");
    expect(id).toMatch(/^[\da-f-]{36}$/);
    const project = { id: id!, name };
    // Preserve confirmed fixture identity even if a later UI assertion fails.
    await confirmed?.(project);
    if (hold) {
      await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("project") === "none");
      await expect(search(page)).toHaveValue("Keep this newer search focused");
      await expect(search(page)).toBeFocused();
    }
    return project;
  } finally {
    await hold?.stop();
  }
}

/** Abort the real outgoing action before dispatch. No fake error response or saved record. */
export async function verifyProjectCreateFailure(
  page: Page,
  project: { id: string; name: string },
  orgId: string,
  supersede: boolean,
  capture: Capture,
) {
  await page.goto("/");
  await openNavigation(page);
  await page.getByRole("button", { name: "New Project", exact: true }).click();
  const field = page.getByRole("textbox", { name: "Project name", exact: true });
  await field.fill(project.name);
  let count = 0;
  let finished = false;
  const abort = Promise.withResolvers<void>();
  const pattern = `${new URL(page.url()).origin}/**`;
  const handler = async (route: Route) => {
    if (!isProjectCreate(route.request(), project.name, orgId)) return route.fallback();
    count++;
    await abort.promise;
    await route.abort("failed");
    finished = true;
  };
  await page.route(pattern, handler);
  try {
    await page.getByRole("button", { name: "Create Project", exact: true }).press("Enter");
    await expect.poll(() => count).toBe(1);
    if (supersede) {
      await chooseSidebarProject(page, "No Project");
      await runPaletteCommand(page, "Search workspace");
      await search(page).fill("Keep newer focus after failed create");
      await expect(search(page)).toBeFocused();
    }
    abort.resolve();
    await expect.poll(() => finished).toBe(true);
    await expect(field).toHaveValue(project.name);
    await expect(field).toHaveAttribute("aria-invalid", "true");
    expect(count, "Transport failure must not automatically retry the uncertain action").toBe(1);
    if (supersede) {
      await expect(page).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("project") === "none");
      await expect(search(page)).toHaveValue("Keep newer focus after failed create");
      await expect(search(page)).toBeFocused();
      await capture("failed-create-preserves-newer-focus");
    } else {
      await expect(field).toBeFocused();
      await capture("failed-create-retains-draft");
      await field.press("Escape");
      await expect(field).toBeHidden();
      await expect(page.getByRole("button", { name: "New Project", exact: true })).toBeFocused();
      await capture("failed-create-escape-recovery");
    }
    return {
      projectId: project.id,
      outgoingCreateActions: count,
      abortedBeforeServerDispatch: true,
      syntheticResponse: false,
      superseded: supersede,
    };
  } finally {
    abort.resolve();
    await page.unroute(pattern, handler);
  }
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

async function expectKeptControls(page: Page, fixture: NavigationFixture) {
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
async function showMoreRequests(page: Page, fixture: NavigationFixture, press = false) {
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
  await expect(page.getByRole("group", { name: /Request \d+ of \d+ in the list/ })).toHaveCount(0);
  await capture("search-arrival");
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expectKeptControls(page, fixture);
}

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

/** Hold delivery of one real response; never synthesize its data or status. */
async function holdResponse(page: Page, match: (request: Request) => boolean) {
  let claimed: Request | undefined;
  let response: APIResponse | undefined;
  let error: unknown;
  let finished = false;
  const delivery = Promise.withResolvers<void>();
  // fallback(), not continue(): another handler on this page or its context still sees every other request.
  const pattern = `${new URL(page.url()).origin}/**`;
  const handler = async (route: Route) => {
    if (claimed || !match(route.request())) return route.fallback();
    claimed = route.request();
    try {
      response = await route.fetch();
      await delivery.promise;
      await route.fulfill({ response });
    } catch (failure) {
      error = failure;
    } finally {
      finished = true;
    }
  };
  await page.route(pattern, handler);
  return {
    async received() {
      await expect.poll(() => Boolean(response) || Boolean(error), { timeout: 30_000 }).toBe(true);
      if (error) throw error;
      expect(response!.ok()).toBe(true);
      return response!.text();
    },
    async deliver({ allowCanceled = false } = {}) {
      delivery.resolve();
      await expect.poll(() => finished, { timeout: 30_000 }).toBe(true);
      if (error && !(allowCanceled && claimed?.failure())) throw error;
      await page.waitForTimeout(300);
    },
    // Its route stays, passing everything on: taking a route off can lose a request the page sends that moment (helpers/action-response.ts).
    async stop() {
      delivery.resolve();
    },
  };
}

export async function verifyPendingNavigation(
  page: Page,
  fixture: NavigationFixture,
  openRequest: NavigationRequest,
  orgId: string,
  capture: Capture,
) {
  await page.goto("/?project=none");
  const row = requestRow(page, openRequest.id);
  await expect(row).toBeVisible();
  const priority = row.getByRole("button", { name: /^Priority:/ });
  const chosen = (await priority.getAttribute("aria-label")) === "Priority: High" ? "Low" : "High";
  const hold = await holdResponse(page, (request) => {
    if (request.method() !== "POST" || !request.headers()["next-action"]) return false;
    try {
      const args: unknown = JSON.parse(request.postData() ?? "null");
      return (
        Array.isArray(args) &&
        args.length === 3 &&
        args[0] === openRequest.id &&
        args[1] === chosen.toLowerCase() &&
        args[2]?.orgId === orgId
      );
    } catch {
      return false;
    }
  });
  try {
    await priority.click();
    await page.getByRole("menuitemcheckbox", { name: chosen, exact: true }).click();
    const body = await hold.received();
    expect(body).toContain('"success":true');
    expect(body).toContain(`"priority":"${chosen.toLowerCase()}"`);
    await expect(row.getByRole("button", { name: `Priority: ${chosen}`, exact: true })).toBeVisible();
    const originalUrl = page.url();
    await chooseSidebarProject(page, fixture.project.name);
    await expect(
      page
        .getByRole("heading", { name: "No matching Requests", exact: true })
        .or(page.getByRole("heading", { name: "No Requests in this Project yet", exact: true })),
    ).toBeVisible();
    await expect(page).toHaveURL(originalUrl);
    await capture("pending-url-held");
    await hold.deliver();
    await expect(page).toHaveURL(
      (url) => url.pathname === "/" && url.searchParams.get("project") === fixture.project.id,
    );
  } finally {
    await hold.stop();
  }
}

export async function verifySupersededSearch(page: Page, fixture: NavigationFixture, capture: Capture) {
  // A loaded exact code opens synchronously. Start a fresh detail document so
  // this different code exercises the real server-search navigation path.
  await page.goto(`/requests/${fixture.requests[1].id}`);
  await expect(page.locator("#request-title")).toContainText(fixture.requests[1].title);
  await runPaletteCommand(page, "Search workspace");
  const target = fixture.requests[0];
  const hold = await holdResponse(page, (request) => {
    const url = new URL(request.url());
    return request.method() === "GET" && url.pathname === "/api/search" && url.searchParams.get("q") === target.code;
  });
  try {
    await search(page).fill(target.code);
    await search(page).press("Enter");
    expect(await hold.received()).toContain(target.id);
    await chooseSidebarProject(page, fixture.project.name);
    await expect(page).toHaveURL(
      (url) => url.pathname === "/" && url.searchParams.get("project") === fixture.project.id,
    );
    await page.locator("#lane-main").focus();
    await page.keyboard.press("Meta+k");
    const field = commandPalette(page).getByRole("combobox", { name: "Find an action or place" });
    await expect(field).toBeFocused();
    await field.fill("All Requests");
    await hold.deliver({ allowCanceled: true });
    await expect(page).toHaveURL(
      (url) => url.pathname === "/" && url.searchParams.get("project") === fixture.project.id,
    );
    await expect(field).toHaveValue("All Requests");
    await expect(field).toBeFocused();
    await capture("superseded-search");
    await field.press("Escape");
  } finally {
    await hold.stop();
  }
}
