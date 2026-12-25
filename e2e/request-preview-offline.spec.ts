import { expect, test } from "./helpers/test";

import { cleanupTestWorkspace, seedPreviewFixtures } from "./helpers/cleanup";
import { provisionAndSignIn } from "./helpers/auth";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { streamedIn } from "./helpers/streamed";

/**
 * #701 (P5): a preview that couldn't read its Request while offline names it by the code its row shows, uses Lane's
 * load-error icon, and reads it again by itself once the connection is back, as the list does, with no Try again.
 */

/** The preview's read of one Request (request-peek-memory.ts), not the list's other reads under /api/requests. */
const isPreviewRead = (url: URL) =>
  /^\/api\/requests\/[0-9a-f-]{36}$/.test(url.pathname) && url.searchParams.has("org");

test("the preview's offline error names the Request and loads again once back online (#701)", async ({
  page,
}, info) => {
  test.setTimeout(300_000);
  const user = await createTestUser("preview-offline");
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await provisionAndSignIn(page, user, { name: "Offline PM", workspaceName: "Lane E2E Preview offline", role: "pm" });
    await seedPreviewFixtures(user.id, ["Read again once the connection is back"]);

    // Every read of the Request fails as it does offline, from the first, so no copy is in the preview's memory.
    await page.route(isPreviewRead, (route) => route.abort("internetdisconnected"));
    await page.goto("/");
    await streamedIn(page);
    const row = page.locator('[data-request-grid] [role="row"][data-request-id]').first();
    const code = (await row.locator("[data-request-code]").textContent())!.trim();
    expect(code).toMatch(/^LAN-\d+$/);

    // #636: the list's preview shows the first Request from arrival.
    const preview = page.getByRole("region", { name: "Request preview" });
    const failed = preview.getByRole("heading", { name: "This Request couldn’t be loaded", exact: true });
    await expect(failed).toBeVisible();
    // The page's own lazy parts arrive first: offline, a part still on its way would fail the page, not the preview.
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await page.context().setOffline(true);
    await expect(preview.locator('[data-slot="page-strip"]')).toContainText(code);
    await expect(preview.locator('[data-slot="page-strip"]')).not.toContainText("Request preview");
    const state = preview
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "This Request couldn’t be loaded", exact: true }) })
      .last();
    await expect(state.locator("svg.lucide-circle-alert")).toHaveCount(1);
    await expect(state.locator("svg.lucide-inbox")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("offline.png") });

    // Back online, the preview reads the Request again by itself.
    await page.unroute(isPreviewRead);
    await page.context().setOffline(false);
    await expect(
      preview.getByRole("heading", { level: 2, name: "Read again once the connection is back", exact: true }),
    ).toBeVisible();
    await expect(failed).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("back-online.png") });
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
