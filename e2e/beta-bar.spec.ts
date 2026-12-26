import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, provisionTestWorkspace } from "./helpers/cleanup";
import { createRoleWorkspace, hydrated, seedRoleRequest } from "./helpers/role-workspace";
import { skipUnlessProductionBuild } from "./helpers/production-build";
import { createTestUser, deleteTestUser, signInTestUser } from "./helpers/test-user";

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

/** What the bar's size depends on: a mouse at a desktop width, a touch tablet, and a phone. */
const SURFACES = [
  { name: "mouse", viewport: { width: 1440, height: 900 }, touch: false, dismiss: 32 },
  { name: "touch tablet", viewport: { width: 1024, height: 768 }, touch: true, dismiss: 36 },
  { name: "phone", viewport: { width: 390, height: 844 }, touch: true, dismiss: 36 },
] as const;

/** Whether a press `dx`, `dy` from Dismiss's centre lands on Dismiss. */
const pressesDismiss = (page: Page, dx: number, dy: number) =>
  dismiss(page).evaluate(
    (button, [x, y]) => {
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2 + x, box.top + box.height / 2 + y);
      return hit?.closest("button") === button;
    },
    [dx, dy],
  );

// Either half: Dismiss is the 32px icon button it was before #634 made --space-8 24px, the theme's touch size on touch
// with a 44px tap target, and the bar is as tall in the server's HTML as once it hydrates (#679).
test("Dismiss is 32px with a mouse and the touch size with a 44px tap target on touch; the bar keeps its height as it hydrates", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const owner = await createTestUser("beta-dismiss");
  try {
    const orgId = await provisionTestWorkspace({
      userId: owner.id,
      email: owner.email,
      name: "Dismiss Measurer",
      workspaceName: "Beta Dismiss",
    });
    for (const surface of SURFACES) {
      const options = { viewport: surface.viewport, hasTouch: surface.touch, isMobile: surface.touch };
      const live = await browser.newContext(options);
      const html = await browser.newContext({ ...options, javaScriptEnabled: false });
      try {
        const page = await live.newPage();
        await signInTestUser(page, owner, orgId);
        await page.goto("/");
        await hydrated(dismiss(page));
        const box = (await dismiss(page).boundingBox())!;
        expect([box.width, box.height], `${surface.name}: Dismiss's size`).toEqual([surface.dismiss, surface.dismiss]);
        if (surface.touch) {
          for (const [dx, dy] of [
            [-21, 0],
            [21, 0],
            [0, -21],
            [0, 21],
          ])
            expect(await pressesDismiss(page, dx, dy), `${surface.name}: a press ${dx}, ${dy} from its centre`).toBe(
              true,
            );
        }
        const hydratedHeight = (await bar(page).boundingBox())!.height;

        // The server's HTML alone: no script measures the bar.
        const serverPage = await html.newPage();
        await signInTestUser(serverPage, owner, orgId);
        await serverPage.goto("/");
        await expect(bar(serverPage)).toBeVisible();
        expect((await bar(serverPage).boundingBox())!.height, `${surface.name}: the server's bar`).toBe(hydratedHeight);
      } finally {
        await live.close();
        await html.close();
      }
    }
  } finally {
    await cleanupTestWorkspace(owner.id);
    await deleteTestUser(owner.id);
  }
});

// #702 (L9): either half. The app frame's "You're offline" line floats at the top of the window; while the beta note
// is shown, it sits below the note rather than over its words. On a phone and at a desktop width, on four pages.
test("offline, the offline line covers none of the beta note's words", async ({ browser }) => {
  skipUnlessProductionBuild(
    "`next dev` compiles each lazy part on its first request, so offline the page can't load them",
  );
  test.setTimeout(240_000);
  const owner = await createTestUser("beta-offline");
  try {
    const orgId = await provisionTestWorkspace({
      userId: owner.id,
      email: owner.email,
      name: "Offline Reader",
      workspaceName: "Beta Offline",
    });
    const requestId = await seedRoleRequest(orgId, { id: owner.id }, "Checkout asks for the card twice");
    for (const surface of [SURFACES[0], SURFACES[2]]) {
      const context = await browser.newContext({
        viewport: surface.viewport,
        hasTouch: surface.touch,
        isMobile: surface.touch,
      });
      try {
        const page = await context.newPage();
        await signInTestUser(page, owner, orgId);
        for (const path of ["/", `/requests/${requestId}`, "/inbox", "/settings/profile"]) {
          await page.goto(path);
          const words = bar(page).getByText(/^Lane is in beta/);
          await expect(words).toBeVisible();
          // The line is its own chunk, fetched once the page is idle (offline-guard.tsx): let it arrive first.
          await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
          await context.setOffline(true);
          const line = page.getByRole("status").filter({ hasText: /^You.re offline$/ });
          await expect(line).toBeVisible();
          const [a, b] = [(await line.boundingBox())!, (await words.boundingBox())!];
          const overlaps = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
          expect(
            overlaps,
            `${surface.name} ${path}: the line ${JSON.stringify(a)}, the words ${JSON.stringify(b)}`,
          ).toBe(false);
          await context.setOffline(false);
          await expect(line).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await cleanupTestWorkspace(owner.id);
    await deleteTestUser(owner.id);
  }
});
