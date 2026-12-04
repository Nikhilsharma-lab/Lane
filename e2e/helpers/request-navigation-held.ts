import { expect, type APIResponse, type Page, type Request, type Route } from "@playwright/test";
import { commandPalette, runPaletteCommand } from "./command-palette";
import {
  chooseSidebarProject,
  openNavigation,
  requestRow,
  search,
  type Capture,
  type NavigationFixture,
  type NavigationRequest,
} from "./request-navigation";

function isProjectCreate(request: Request, name: string, orgId: string) {
  if (request.method() !== "POST" || !request.headers()["next-action"]) return false;
  try {
    const args: unknown = JSON.parse(request.postData() ?? "null");
    return Array.isArray(args) && args.length === 2 && args[0]?.name === name && args[1]?.orgId === orgId;
  } catch {
    return false;
  }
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
