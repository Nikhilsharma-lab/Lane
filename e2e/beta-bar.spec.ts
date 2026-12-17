import { expect, test, type Page } from "./helpers/test";
import { createRoleWorkspace, hydrated, seedRoleRequest } from "./helpers/role-workspace";

/**
 * #639 (spec #631, #599, #606 item 7): Lane's one beta note is Arc's Announcement bar at the top of the page pane,
 * beside the sidebar, Settings included. While Bug reports are on it asks "Found something broken?" and its
 * "Report a bug" opens #637's popup; while they are off it is the note alone. Dismissing it is remembered.
 *
 * As report-a-bug.spec.ts: `LANE_BUG_REPORTS=1 LANE_GITHUB_ISSUES_TOKEN=made-up` in front of the command for the "on"
 * half (local database only), nothing for the "off" half.
 */
const ON = process.env.LANE_BUG_REPORTS === "1";
const LOCAL = process.env.LANE_E2E_LOCAL_DATABASE === "1";
const ASKING = "Lane is in beta and free while it is. Found something broken?";
const NOTE = "Lane is in beta and free while it is.";

const bar = (page: Page) => page.getByRole("region", { name: "Beta", exact: true });
const action = (page: Page) => bar(page).getByRole("button", { name: "Report a bug", exact: true });
const dismiss = (page: Page) => bar(page).getByRole("button", { name: "Dismiss", exact: true });
const row = (page: Page) => page.locator("#lane-sidebar").getByRole("button", { name: /^Report a bug/ });
const popup = (page: Page) => page.getByRole("dialog", { name: "Report a bug", exact: true });

/** The bar is inside the page pane, at its top, and to the right of the sidebar rather than over it. Settings has no
 * workspace sidebar: there it opens the pane alone. */
async function besideTheSidebar(page: Page) {
  await expect(page.getByRole("main").getByRole("region", { name: "Beta", exact: true })).toBeVisible();
  const sidebar = (await page.locator("#lane-sidebar").count())
    ? await page.locator("#lane-sidebar").boundingBox()
    : null;
  const box = (await bar(page).boundingBox())!;
  if (sidebar && sidebar.width > 0) expect(box.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width - 1);
}

test.describe("the beta bar, Bug reports off", () => {
  test.skip(ON, "runs while LANE_BUG_REPORTS is off, the default");

  test("the note shows on Requests, a Request, the Inbox and Settings, with no action, and stays dismissed", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const team = await createRoleWorkspace(browser, "Beta Harbour", ["admin", "member"]);
    try {
      const { page, id } = team.people.member;
      const requestId = await seedRoleRequest(team.orgId, { id }, "Checkout asks for the card twice");
      for (const path of ["/", `/requests/${requestId}`, "/inbox", "/settings/profile"]) {
        await page.goto(path);
        await besideTheSidebar(page);
        await expect(bar(page)).toContainText(NOTE);
        await expect(bar(page)).not.toContainText("Found something broken?");
        await expect(bar(page).getByRole("button", { name: /Report a bug/ })).toHaveCount(0);
      }

      await page.goto("/");
      await hydrated(dismiss(page));
      await dismiss(page).click();
      await expect(bar(page)).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
      await expect(bar(page)).toHaveCount(0);
      // Someone else's browser still has it.
      await team.people.admin.page.goto("/");
      await expect(bar(team.people.admin.page)).toContainText(NOTE);
    } finally {
      await team.close();
    }
  });
});

test.describe("the beta bar, Bug reports on", () => {
  test.skip(!ON || !LOCAL, "needs LANE_BUG_REPORTS=1 and a local database, as report-a-bug.spec.ts does");

  test("Report a bug opens the popup and focus comes back to it; dismissed, the sidebar row stays", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const team = await createRoleWorkspace(browser, "Beta Bay", ["admin", "viewer"]);
    try {
      const { page } = team.people.viewer;
      for (const path of ["/", "/settings/profile"]) {
        await page.goto(path);
        await besideTheSidebar(page);
        await expect(bar(page)).toContainText(ASKING);
      }

      await page.goto("/");
      await hydrated(action(page));
      await action(page).click();
      await expect(popup(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popup(page)).toHaveCount(0);
      await expect(action(page)).toBeFocused();

      // From the keyboard too.
      await action(page).press("Enter");
      await expect(popup(page)).toBeVisible();
      await popup(page).getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(action(page)).toBeFocused();

      await dismiss(page).click();
      await expect(bar(page)).toHaveCount(0);
      await page.reload();
      await expect(row(page)).toBeVisible();
      await expect(bar(page)).toHaveCount(0);
    } finally {
      await team.close();
    }
  });
});
