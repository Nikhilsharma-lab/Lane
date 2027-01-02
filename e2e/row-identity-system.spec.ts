import { expect, test, type Locator, type Page } from "./helpers/test";
import { cleanupTestWorkspace, seedRowIdentityFixtures } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";

// The Request seedRowIdentityFixtures files: its typed title, and the Problem to solve its page shows.
const TYPED_TITLE = "Add a changelog panel to every workspace";
const PROBLEM_TO_SOLVE = "Help customers understand why their Requests changed";

const SURFACES = [
  {
    slug: "light-desktop",
    colorScheme: "light" as const,
    viewport: { width: 1280, height: 800 },
  },
  {
    slug: "dark-desktop",
    colorScheme: "dark" as const,
    viewport: { width: 1280, height: 800 },
  },
  {
    slug: "light-mobile",
    colorScheme: "light" as const,
    viewport: { width: 390, height: 844 },
  },
  {
    slug: "dark-mobile",
    colorScheme: "dark" as const,
    viewport: { width: 390, height: 844 },
  },
] as const;

async function applySurface(page: Page, surface: (typeof SURFACES)[number]) {
  await page.setViewportSize(surface.viewport);
  await page.emulateMedia({ colorScheme: surface.colorScheme });

  if (surface.colorScheme === "dark") {
    await expect(page.locator("html")).toHaveClass(/dark/);
  } else {
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  }
}

async function expectRequestLanes(row: Locator) {
  // Production rows use the Requests grid, not the retired Arc Row slots.
  const cells = row.getByRole("gridcell");
  await expect(cells).toHaveCount(2);
  await expect(cells.nth(0).getByRole("checkbox")).toHaveCount(1);
  await expect(cells.nth(1).getByRole("link")).toBeVisible();
  // Compact rows hide the code visually, while keeping it in the row's name.
  await expect(cells.nth(1).locator("[data-request-code]")).toHaveText(/^LAN-\d+$/);
  await expect(row).toHaveAccessibleName(/^LAN-\d+, /);
  const geometry = await row.evaluate((element) => ({
    width: element.clientWidth,
    contentWidth: element.scrollWidth,
  }));
  expect(geometry.contentWidth).toBeLessThanOrEqual(geometry.width);
}

/**
 * Plan item 2.7: the notification row's own fixed lanes, [dot] [Request and
 * event] [toggle], on the 44px request row height, in place of the Arc row
 * slots it does not use.
 */
async function expectNotificationLanes(row: Locator) {
  const lead = row.locator('span[aria-hidden="true"]').first();
  const content = row.locator("[data-inbox-open]");
  const toggle = row.getByRole("button", { name: /^Mark .+ (read|unread)$/ });

  // The dot lane is --space-4: 14px since Tight spacing (#634).
  await expect(lead).toHaveCSS("width", "14px");
  await expect(content).toHaveCSS("min-width", "0px");

  const boxes = await Promise.all([lead.boundingBox(), content.boundingBox(), toggle.boundingBox(), row.boundingBox()]);
  expect(boxes.every(Boolean)).toBe(true);
  expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x);
  expect(boxes[1]!.x).toBeLessThan(boxes[2]!.x);
  expect(boxes[3]!.height).toBeGreaterThanOrEqual(44);
}

async function hidePreviewChrome(page: Page) {
  await page.addStyleTag({
    // Keep timestamp geometry while removing time-dependent snapshot text.
    content: "nextjs-portal { display: none !important; } time { visibility: hidden !important; }",
  });
}

test("rows and identities keep one contract on every surface", async ({ page }) => {
  const user = await createTestUser("row-identity");

  try {
    await provisionAndSignIn(page, user, {
      name: "Row Identity Test",
      workspaceName: "Row Identity Workspace",
    });

    const { requestId } = await seedRowIdentityFixtures(user.id);

    for (const surface of SURFACES) {
      await applySurface(page, surface);
      await page.goto("/");
      await hidePreviewChrome(page);
      // #286 (C7): the list names a Request by its typed title; "Problem to solve" is only on its page.
      const requestRow = page.getByRole("row", {
        name: new RegExp(`^LAN-\\d+, ${TYPED_TITLE}\\. `),
      });
      await expect(requestRow).toBeVisible();
      await expectRequestLanes(requestRow);
      await expect(requestRow.locator("a[data-request-title]")).toHaveText(TYPED_TITLE);
      await expect(requestRow.getByRole("checkbox", { name: `Select ${TYPED_TITLE}`, exact: true })).toHaveCount(1);
      await expect(requestRow).not.toContainText(PROBLEM_TO_SOLVE);
      await expect(requestRow).toHaveScreenshot(
        `request-row-${surface.slug}.png`,
        // Dates vary between runs; keep their layout but omit their painted text.
        { animations: "disabled" },
      );

      await page.goto(`/requests/${requestId}`);
      await hidePreviewChrome(page);
      const commentGroup = page.getByRole("list", { name: "What happened and what was said", exact: true });
      await expect(commentGroup).toBeVisible();
      const comment = commentGroup
        .getByRole("listitem")
        .filter({ has: page.getByRole("article") })
        .first();
      await expect(comment).toContainText("Row Identity Test");
      // Since #326 Arc's comment thread names the author on the comment itself; its initials mark is decorative.
      await expect(comment.getByRole("article", { name: "Comment by Row Identity Test", exact: true })).toBeVisible();
      await expect(comment.locator('[aria-hidden="true"]').filter({ hasText: /^RI$/ })).toHaveCount(1);
      await expect(commentGroup).toHaveScreenshot(`comment-row-${surface.slug}.png`, { animations: "disabled" });

      // Plan item 2.7 (decision D7), #204 and #205: the Inbox page's rows carry data-inbox-item; the seeded
      // notification is For your information (the bell link counts only Needs-you items, "Inbox, N need you").
      const notifications = page.getByRole("link", {
        name: /^Inbox/,
      });
      if (surface.viewport.width < 640) {
        await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
      }
      await notifications.click();
      await expect(page).toHaveURL(/\/inbox$/);
      // On a phone, choosing Inbox puts the sidebar away, as every other sidebar destination does.
      if (surface.viewport.width < 640)
        await expect(page.locator('button[aria-label="Expand sidebar"]').first()).toHaveAttribute(
          "aria-expanded",
          "false",
        );
      const notificationRow = page
        .getByRole("region", { name: "For your information" })
        .locator("[data-inbox-item]")
        .first();
      await expect(notificationRow).toBeVisible();
      await expectNotificationLanes(notificationRow);
      const readAction = notificationRow.getByRole("button", {
        name: /^Mark .+ read$/,
      });
      await expect(readAction).toBeVisible();
      const iconContrast = await readAction.locator("svg").evaluate((icon) => ({
        color: getComputedStyle(icon).color,
        background: getComputedStyle(icon.closest<HTMLElement>("button")!).backgroundColor,
      }));
      expect(iconContrast.color).not.toBe(iconContrast.background);
      // The pointer is still where it chose Inbox; on a phone the two-line row (#284) now lies under it, and this
      // device has a fine pointer, so the row would show its hover. The shot is of the row at rest, untinted.
      await page.mouse.move(0, 0);
      await expect(notificationRow).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(notificationRow).toHaveScreenshot(`notification-row-${surface.slug}.png`, {
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      if (surface.viewport.width < 640) await page.keyboard.press("Escape");
    }
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
