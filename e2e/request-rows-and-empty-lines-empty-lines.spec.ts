import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, finishFirstRuns } from "./helpers/cleanup";
import { withE2EDatabase } from "./helpers/database";
import { createTestUser, deleteTestUser, signInTestUser, type TestUser } from "./helpers/test-user";
import { addTestMember } from "./helpers/workspaces";
import { provisionAndSignIn } from "./helpers/auth";
import { streamedIn } from "./helpers/streamed";
import { row, SCHEMES, scheme, seed, shot } from "./request-rows-and-empty-lines-fixtures";

/**
 * Build 5.3 of #256 (#274): Request rows, status pills, empty lines and toolbar menus, driven as a person would.
 * A22 chips never overlap at 768 and 1024; A25 selected rows and the active Project keep their colours; A28 menu
 * icons; A213 priority at every status, changeable only while Open; A228 greyed statuses say why; chip text is at
 * least 11px and the Needs a PRD badge passes contrast in light and dark; phone titles take two lines; a slow tap shows
 * it is working. A224 each pill's own empty line; A215 chips and the match bar only for added filters, and Clear all
 * keeps the page's Project; A226 and A227 the Display and Add filter popovers.
 */

const activeFilters = (page: Page) => page.locator('[aria-label="Active filters"]');

test("each status pill has its own empty line; chips only for added filters (#274, A224, A215)", async ({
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
    // #636: the pills and the empty lines across the list's full width, as before the preview showed from arrival.
    await page.addInitScript(() => window.localStorage.setItem("lane:request-preview", "folded"));
    const pills = page.getByRole("group", { name: "Status views", exact: true });
    const pill = (name: string) => pills.getByRole("button", { name, exact: true });
    const line = (title: string) => page.getByRole("heading", { level: 2, name: title, exact: true });

    // On an empty Project page, each pill's line: no chip, no match bar, no Clear filters; Open's has New Request.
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
        await pill(name).click();
        const heading = line(title);
        await expect(heading).toBeVisible();
        const state = page.locator("section").filter({ has: heading });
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

    // A status chosen from Add filter presses its pill and still makes no chip.
    await page.locator('[data-slot="requests-toolbar"] [data-filter-trigger]').click();
    const addFilter = page.getByRole("dialog", { name: "Add filter" });
    await expect(addFilter.getByRole("menuitem", { name: /^Project/ })).toHaveCount(0);
    await addFilter.getByRole("menuitem", { name: /^Status/ }).click();
    await addFilter.getByRole("menuitemradio", { name: /^Closed/ }).click();
    await expect(line("Nothing is Closed yet")).toBeVisible();
    await expect(pill("Closed")).toHaveAttribute("aria-pressed", "true");
    await expect(activeFilters(page)).toHaveCount(0);

    // An added filter brings the generic line, its chip and the match bar; Clear filters keeps the pill and the Project.
    await pill("Done").click();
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

    // On a Project page with Requests, a pill adds no chip; Clear all clears the added filter and keeps the Project.
    await page.goto(`/?project=${seeded.project}`);
    await expect(row(page, seeded.open)).toBeVisible();
    await pill("Open").click();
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

    // The whole list: a pill with nothing in it says so in its own words too.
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

    // A29: the "N more" menu insets its items with their glyphs. Its items are the status choices, so a screen reader
    // hears which one is current, not only a check mark it can't see.
    await page.setViewportSize({ width: 480, height: 844 });
    await page.goto("/");
    const more = page.locator("[data-status-more] button").first();
    await expect(more).toBeVisible();
    await more.click();
    const items = page.getByRole("menuitemradio");
    expect(await items.count()).toBeGreaterThan(0);
    for (const item of await items.all()) {
      await expect(item.locator("svg").first()).toBeVisible();
      await expect(item).toHaveAttribute("aria-checked", "false");
    }
    await shot(page, info, "status-more");
    await page.keyboard.press("Escape");

    // Touch: a slow tap on a row shows it is pressed and, after 0.15s, a working line. At 320 no status pill fits (#634's
    // compact sizes fit All and "6 more" at 390), so the current view opens the menu (A29).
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
      // A29: where no pill fits, the current view opens the menu and is checked there.
      await tapPage.locator("[data-status-more] button").filter({ visible: true }).first().tap();
      const all = tapPage.getByRole("menuitemradio", { name: "All", exact: true });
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
