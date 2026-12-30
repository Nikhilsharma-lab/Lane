import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, finishFirstRuns } from "./helpers/cleanup";
import { withE2EDatabase } from "./helpers/database";
import { createTestUser, deleteTestUser, signInTestUser, type TestUser } from "./helpers/test-user";
import { addTestMember } from "./helpers/workspaces";
import { provisionAndSignIn } from "./helpers/auth";
import { streamedIn } from "./helpers/streamed";
import { row, SCHEMES, scheme, seed, shot } from "./request-rows-and-empty-lines-fixtures";
import { chooseView, emptyIconInk, statusButton } from "./request-rows-and-empty-lines-checks";

/**
 * Build 5.3 of #256 (#274): Request rows, the status menu (spec #715, #717), empty lines and toolbar menus, driven as a
 * person would.
 * A22 chips never overlap at 768 and 1024; A25 selected rows and the active Project keep their colours; A28 menu
 * icons; A213 priority at every status, changeable only while Open; A228 greyed statuses say why; chip text is at
 * least 11px and the Needs a PRD badge passes contrast in light and dark; phone titles take two lines; a slow tap shows
 * it is working. A224 each status view's own empty line, its icon in the muted ink (#717); A215 chips and the match
 * bar only for added filters, and Clear all keeps the page's Project; A226 and A227 the Display and Add filter
 * popovers; A29 the status menu's radios.
 */

const activeFilters = (page: Page) => page.locator('[aria-label="Active filters"]');

test("each status view has its own quiet empty line; chips only for added filters (#274, #717, A224, A215)", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(600_000);
  let owner: TestUser | undefined;
  const teammates: TestUser[] = [];
  try {
    owner = await createTestUser("rows-empty-lines");
    const orgId = await provisionAndSignIn(page, owner, { name: "Empty Lines Owner", workspaceName: "Empty lines" });
    const seeded = await seed(orgId, owner.id);
    await page.setViewportSize({ width: 1440, height: 900 });
    // #636: the status menu and the empty lines across the list's full width, as before the preview showed from arrival.
    await page.addInitScript(() => window.localStorage.setItem("lane:request-preview", "folded"));
    const line = (title: string) => page.getByRole("heading", { level: 2, name: title, exact: true });

    // On an empty Project page, each status view's line: no chip, no match bar, no Clear filters; Open's has New
    // Request.
    await page.goto(`/?project=${seeded.emptyProject}`);
    await expect(line("No Requests in this Project yet")).toBeVisible();

    // #701 (L4): the empty Project's line offers New Request, into that Project, to the Admin and the Member; the
    // Viewer, who files nothing, gets the heading alone.
    for (const role of ["admin", "member", "viewer"] as const) {
      const context = role === "admin" ? undefined : await browser.newContext();
      try {
        let on = page;
        if (context) {
          const teammate = await createTestUser(`rows-empty-lines-${role}`);
          teammates.push(teammate);
          await addTestMember(orgId, teammate.id, role);
          await withE2EDatabase(async (sql) => {
            await sql`update profiles set last_workspace_id = ${orgId} where id = ${teammate.id}`;
            await finishFirstRuns(sql, orgId, [teammate.id], "joined");
          });
          on = await context.newPage();
          await on.setViewportSize({ width: 1440, height: 900 });
          await on.addInitScript(() => window.localStorage.setItem("lane:request-preview", "folded"));
          await signInTestUser(on, teammate, orgId);
          await on.goto(`/?project=${seeded.emptyProject}`);
        }
        const heading = on.getByRole("heading", { level: 2, name: "No Requests in this Project yet", exact: true });
        await expect(heading).toBeVisible();
        const state = on.locator("section").filter({ has: heading });
        const newRequest = state.getByRole("link", { name: "New Request", exact: true });
        const sentence = state.getByText("Create a Request to get started.", { exact: true });
        if (role === "viewer") {
          await expect(newRequest).toHaveCount(0);
          await expect(sentence).toHaveCount(0);
        } else {
          await expect(newRequest).toBeVisible();
          await expect(newRequest).toHaveAttribute("href", `/intake?project=${seeded.emptyProject}`);
          await expect(sentence).toBeVisible();
        }
        // #717: an empty line reads as quiet, never as a win.
        const ink = await emptyIconInk(state);
        expect(ink.icon).toBe(ink.muted);
        await shot(on, info, `empty-project-${role}`);
      } finally {
        await context?.close();
      }
    }
    const lines = [
      ["Open", "Nothing is Open", "New Requests start here."],
      ["In progress", "Nothing is In progress", "Requests move here when someone picks them up."],
      ["Done", "Nothing is Done", "Requests move here when the work is finished."],
      ["Measuring", "Nothing is Measuring", "Requests move here once their work is released."],
      ["Closed", "Nothing is Closed yet", "Requests close when the result is recorded."],
      ["Due soon or overdue", "No results are due soon", ""],
    ] as const;
    for (const colorScheme of SCHEMES) {
      await scheme(page, colorScheme);
      for (const [name, title, description] of lines) {
        await chooseView(page, name);
        const heading = line(title);
        await expect(heading).toBeVisible();
        const state = page.locator("section").filter({ has: heading });
        // #717: the view's glyph in the muted ink, never the success green (Done's and Closed's own colour).
        const ink = await emptyIconInk(state);
        expect(ink.icon).toBe(ink.muted);
        expect(ink.icon).not.toBe(ink.success);
        if (description) await expect(state.getByText(description, { exact: true })).toBeVisible();
        await expect(state.getByRole("link", { name: "New Request", exact: true })).toHaveCount(
          name === "Open" ? 1 : 0,
        );
        await expect(state.getByRole("button")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Clear filters", exact: true })).toHaveCount(0);
        await expect(activeFilters(page)).toHaveCount(0);
        await expect(page).toHaveURL((url) => url.searchParams.get("project") === seeded.emptyProject);
        await shot(page, info, `empty-${name}-${colorScheme}`);
      }
    }
    await scheme(page, "light");

    // A status chosen from Add filter becomes the status menu's view and still makes no chip.
    await page.locator('[data-slot="requests-toolbar"] [data-filter-trigger]').click();
    const addFilter = page.getByRole("dialog", { name: "Add filter" });
    await expect(addFilter.getByRole("menuitem", { name: /^Project/ })).toHaveCount(0);
    await addFilter.getByRole("menuitem", { name: /^Status/ }).click();
    await addFilter.getByRole("menuitemradio", { name: /^Closed/ }).click();
    await expect(line("Nothing is Closed yet")).toBeVisible();
    await expect(statusButton(page)).toHaveAccessibleName("Closed 0 Requests");
    await expect(activeFilters(page)).toHaveCount(0);

    // An added filter brings the generic line, its chip and the match bar; Clear filters keeps the view and the Project.
    await chooseView(page, "Done");
    await page.getByRole("button", { name: "Filter by title", exact: true }).click();
    await page.getByRole("searchbox", { name: "Filter by title", exact: true }).fill("zzz");
    await page.keyboard.press("Escape");
    await expect(line("No matching Requests")).toBeVisible();
    await expect(page.getByText("Change or clear your filters.", { exact: true })).toBeVisible();
    await expect(activeFilters(page)).toBeVisible();
    await expect(activeFilters(page).getByRole("button", { name: "Remove Title: zzz", exact: true })).toBeVisible();
    await expect(activeFilters(page).getByRole("button", { name: /^Remove (Status|Project)/ })).toHaveCount(0);
    await expect(page.getByText("0 Requests match", { exact: true })).toBeVisible();
    await shot(page, info, "empty-added-filter");
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await expect(line("Nothing is Done")).toBeVisible();
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get("project") === seeded.emptyProject &&
        url.searchParams.get("status") === "done" &&
        !url.searchParams.get("title"),
    );
    await expect(activeFilters(page)).toHaveCount(0);

    // On a Project page with Requests, a status view adds no chip; Clear all clears the added filter and keeps the
    // Project.
    await page.goto(`/?project=${seeded.project}`);
    await expect(row(page, seeded.open)).toBeVisible();
    await chooseView(page, "Open");
    await expect(row(page, seeded.open)).toBeVisible();
    await expect(activeFilters(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Filter by title", exact: true }).click();
    await page.getByRole("searchbox", { name: "Filter by title", exact: true }).fill("checkout");
    await page.keyboard.press("Escape");
    await expect(page.getByText("1 Request matches", { exact: true })).toBeVisible();
    await activeFilters(page).getByRole("button", { name: "Clear all", exact: true }).click();
    await expect(activeFilters(page)).toHaveCount(0);
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get("project") === seeded.project &&
        url.searchParams.get("status") === "open" &&
        !url.searchParams.get("title"),
    );
    await expect(page.getByRole("heading", { level: 1, name: "Checkout and billing redesign" })).toBeVisible();

    // The whole list: a status view with nothing in it says so in its own words too.
    await page.goto("/?status=measuring");
    await expect(line("Nothing is Measuring")).toBeVisible();
    await expect(activeFilters(page)).toHaveCount(0);

    // On the whole list Add filter offers Project: a Project added there is a chip, and Clear all clears it (A215).
    await page.goto("/");
    await streamedIn(page);
    await expect(row(page, seeded.done)).toBeVisible();
    await page.locator('[data-slot="requests-toolbar"] [data-filter-trigger]').click();
    const listFilter = page.getByRole("dialog", { name: "Add filter" });
    await listFilter.getByRole("menuitem", { name: /^Project/ }).click();
    await listFilter.getByRole("menuitemradio", { name: /^Checkout and billing redesign/ }).click();
    await expect(row(page, seeded.done)).toHaveCount(0);
    await expect(row(page, seeded.open)).toBeVisible();
    await expect(
      activeFilters(page).getByRole("button", { name: "Remove Project: Checkout and billing redesign", exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.get("project") === seeded.project);
    await activeFilters(page).getByRole("button", { name: "Clear all", exact: true }).click();
    await expect(activeFilters(page)).toHaveCount(0);
    await expect(page).toHaveURL((url) => !url.searchParams.has("project"));
    await expect(row(page, seeded.done)).toBeVisible();

    // A29, #717: the status menu insets its items with their glyphs and counts. Its items are the status choices, so a
    // screen reader hears which one is current, not only a check mark it can't see.
    await page.setViewportSize({ width: 480, height: 844 });
    await page.goto("/?status=due");
    await expect(statusButton(page)).toHaveAccessibleName(/^Due soon or overdue \d+ Requests?$/);
    await statusButton(page).click();
    const items = page.getByRole("menuitemradio");
    await expect(items).toHaveCount(7);
    for (const item of await items.all()) {
      await expect(item.locator("svg").first()).toBeVisible();
      await expect(item).toHaveAccessibleName(/ \d+$/);
    }
    await expect(page.getByRole("menuitemradio", { checked: true })).toHaveAccessibleName(/^Due soon or overdue \d+$/);
    await shot(page, info, "status-menu");
    await page.keyboard.press("Escape");

    // Touch: a slow tap on a row shows it is pressed and, after 0.15s, a working line. At 320 the status menu is the same
    // one button, and the current view is checked in it (A29).
    const phone = await browser.newContext({
      storageState: await page.context().storageState(),
      viewport: { width: 320, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const tapPage = await phone.newPage();
      // Every read of the tapped Request is slow, its load-ahead included, so the tap waits on the network.
      await tapPage.route(`**/requests/${seeded.inProgress}**`, async (route) => {
        await new Promise((done) => setTimeout(done, 3_000));
        await route.continue().catch(() => {});
      });
      await tapPage.goto("/");
      const tapped = row(tapPage, seeded.inProgress);
      await expect(tapped).toBeVisible();
      // A29: the current view is checked in the menu.
      await statusButton(tapPage).tap();
      const all = tapPage.getByRole("menuitemradio", { name: /^All \d+$/ });
      await expect(all.locator("svg.lucide-check")).toBeVisible();
      await expect(all).toHaveAttribute("aria-checked", "true");
      await expect(tapPage.getByRole("menuitemradio", { checked: true })).toHaveCount(1);
      await tapPage.keyboard.press("Escape");
      await expect(tapPage.getByRole("menu")).toHaveCount(0);
      await tapped.locator("a[data-request-title]").tap();
      await expect(tapped).toHaveAttribute("data-pressed", "");
      // The working line is drawn while the page is on its way and waits the placeholder's 0.15s before it shows.
      const working = await tapped.evaluate((element) => {
        const after = getComputedStyle(element, "::after");
        return { content: after.content, delay: after.animationDelay.split(",")[0].trim() };
      });
      expect(working.content).not.toBe("none");
      expect(working.delay).toBe("0.15s");
      await tapPage.screenshot({ path: info.outputPath("slow-tap.png") });
      await tapPage.unrouteAll({ behavior: "ignoreErrors" });
    } finally {
      await phone.close();
    }
  } finally {
    if (owner) {
      await cleanupTestWorkspace(owner.id);
      await deleteTestUser(owner.id);
    }
    for (const teammate of teammates) await deleteTestUser(teammate.id);
  }
});

test("the status menu is one button at every width, its name whole, its counts the list's, beside borderless tools (#717)", async ({
  page,
}, info) => {
  test.setTimeout(300_000);
  let owner: TestUser | undefined;
  try {
    owner = await createTestUser("rows-status-menu");
    const orgId = await provisionAndSignIn(page, owner, { name: "Status Menu Owner", workspaceName: "Status menu" });
    const seeded = await seed(orgId, owner.id);
    for (const colorScheme of SCHEMES) {
      await scheme(page, colorScheme);
      for (const width of [390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        // The longest view's name, beside the preview where the list is narrowest.
        await page.goto("/?status=due");
        await expect(statusButton(page)).toHaveAccessibleName(/^Due soon or overdue \d+ Requests?$/);
        const toolbar = await page
          .locator('[data-slot="requests-toolbar"]')
          .filter({ visible: true })
          .evaluate((bar) => {
            const box = bar.getBoundingClientRect();
            const name = Array.from(bar.querySelectorAll("button span")).find(
              (span) => span.textContent === "Due soon or overdue",
            );
            return {
              menus: bar.querySelectorAll('button[aria-haspopup="menu"]').length,
              name: name ? { whole: name.scrollWidth <= name.clientWidth + 0.5, text: name.textContent } : null,
              inside: Array.from(bar.querySelectorAll("button"), (button) => {
                const own = button.getBoundingClientRect();
                return own.left >= box.left - 0.5 && own.right <= box.right + 0.5;
              }).every(Boolean),
              // No two buttons overlap: the menu's whole name never runs under the tools.
              apart: Array.from(bar.querySelectorAll("button"), (button) => button.getBoundingClientRect()).every(
                (one, index, all) =>
                  all.every(
                    (other, at) =>
                      at === index ||
                      one.right <= other.left + 0.5 ||
                      other.right <= one.left + 0.5 ||
                      one.bottom <= other.top + 0.5 ||
                      other.bottom <= one.top + 0.5,
                  ),
              ),
              bordered: Array.from(bar.querySelectorAll("button"))
                .filter((button) => {
                  const style = getComputedStyle(button);
                  return (
                    ["Top", "Right", "Bottom", "Left"].some(
                      (side) =>
                        parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
                        style.getPropertyValue(`border-${side.toLowerCase()}-color`) !== "rgba(0, 0, 0, 0)",
                    ) || style.boxShadow !== "none"
                  );
                })
                .map((button) => button.getAttribute("aria-label") ?? button.textContent),
            };
          });
        expect(toolbar, `${colorScheme} ${width}`).toEqual({
          menus: 1,
          name: { whole: true, text: "Due soon or overdue" },
          inside: true,
          apart: true,
          bordered: [],
        });
        await shot(page, info, `status-menu-${colorScheme}-${width}`);
      }
    }
    await scheme(page, "light");

    // The menu's counts are the list's own group counts, on the whole list and on a Project page.
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [address, counts] of [
      ["/", { All: 4, Open: 2, "In progress": 1, Done: 1, Measuring: 0, Closed: 0, "Due soon or overdue": 0 }],
      [`/?project=${seeded.project}`, { All: 1, Open: 1, "In progress": 0, Done: 0, Measuring: 0, Closed: 0 }],
    ] as const) {
      await page.goto(address);
      await expect(row(page, seeded.open)).toBeVisible();
      const headers = await page
        .locator("[data-request-grid]")
        .evaluate((grid) =>
          Object.fromEntries(
            Array.from(grid.querySelectorAll('[data-grid-row^="g:"]'), (header) =>
              header.getAttribute("aria-label")!.split(", "),
            ),
          ),
        );
      await statusButton(page).click();
      const items = await page.getByRole("menuitemradio").allTextContents();
      await page.keyboard.press("Escape");
      for (const [name, count] of Object.entries(counts)) {
        expect(items, `${address}: ${name}`).toContain(`${name} ${count}`);
        if (name !== "All" && name !== "Due soon or overdue" && count > 0)
          expect(headers[name], `${address}: the ${name} header`).toBe(`${count} Request${count === 1 ? "" : "s"}`);
      }
    }
  } finally {
    if (owner) {
      await cleanupTestWorkspace(owner.id);
      await deleteTestUser(owner.id);
    }
  }
});
