import { expect, test, type Page } from "./helpers/test";

import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, hydrated, seedRoleRequest } from "./helpers/role-workspace";

// #534 (#497): a measured Open Request without a PRD wears "Needs a PRD or brief" on the list, its PRD section says
// "Needed before this can be picked up." (#719: the Alert under the title is gone), and adding a PRD on the Request
// page lets it be picked up.
// #718: the bar never greys Pick up; it offers whoever can add the PRD "Add PRD or brief", which brings the PRD
// section's own control into the column's view and focuses it without moving the frame around the column.

const LINK = "https://docs.google.com/document/d/checkout-prd";
const NEEDS = "Needs a PRD or brief";
const NEEDED = "Needed before this can be picked up.";

const row = (page: Page, id: string) =>
  page.locator(`[data-request-grid] [data-request-id="${id}"]`).filter({ visible: true });
const badge = (page: Page, id: string) => row(page, id).locator('[data-row-property="needs-prd"]');
/** The scroll of every box around the page's pane, up to the document: the frame, which the jump never moves (#699). */
const frameScroll = (page: Page) =>
  page.evaluate(() => {
    const pane = document.querySelector("main")!;
    const frame: number[] = [];
    for (let node = pane.parentElement; node; node = node.parentElement) frame.push(node.scrollTop, node.scrollLeft);
    return frame;
  });
const strip = (page: Page) => page.locator('[data-slot="page-strip"] [data-slot="request-lifecycle-actions"]');

test("#534, #718: the list badge, the bar's Add PRD or brief, and a PRD that lets pickup through", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const workspace = await createRoleWorkspace(browser, "PRD pickup", ["admin"]);
  try {
    const { admin } = workspace.people;
    const page = admin.page;
    const needs = await seedRoleRequest(workspace.orgId, admin, "Checkout asks for the card again");
    const withPrd = await seedRoleRequest(workspace.orgId, admin, "Saved cards survive a failed payment");
    const [noMeasure, pickedUp] = await withE2EDatabase(async (sql) => {
      await sql`update requests set prd_url = ${LINK} where id = ${withPrd}`;
      const [{ id: copy }] = await sql<{ id: string }[]>`
        insert into requests ${sql({ org_id: workspace.orgId, title: "Fix the button label", description: "A copy change.", created_by: admin.id, no_measurable_impact_reason: "A copy change" })}
        returning id`;
      // Picked up before the rule, with no PRD: it stays without one and wears no warning.
      const before = await seedRoleRequest(workspace.orgId, admin, "Picked up before the rule");
      await sql`update requests set status = 'in_progress', assigned_to = ${admin.id} where id = ${before}`;
      return [copy, before];
    });

    await test.step("the badge shows only on the Open, measured Request without a PRD", async () => {
      await page.goto("/");
      await expect(badge(page, needs)).toHaveText(NEEDS);
      await expect(row(page, needs)).toHaveAttribute("aria-label", new RegExp(`Open, ${NEEDS},`));
      for (const id of [withPrd, noMeasure, pickedUp]) {
        await expect(row(page, id)).toBeVisible();
        await expect(badge(page, id)).toHaveCount(0);
      }
    });

    for (const width of [1440, 390])
      await test.step(`at ${width}, the bar offers Add PRD or brief, which focuses the section's control alone`, async () => {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(`/requests/${needs}`);
        await expect(page.getByRole("region", { name: "PRD or brief", exact: true })).toContainText(NEEDED);
        await expect(page.getByRole("main").getByText("Can’t pick up yet")).toHaveCount(0);
        const bar = page.getByRole("main").locator('[data-slot="page-strip"]');
        await expect(bar.getByRole("button", { name: "Pick up" })).toHaveCount(0);
        const fix = bar.getByRole("button", { name: "Add PRD or brief", exact: true });
        await hydrated(fix);
        const before = await frameScroll(page);
        const barTop = (await bar.boundingBox())!.y;
        await fix.click();
        const control = page.getByRole("region", { name: "PRD or brief", exact: true }).getByRole("button", {
          name: "Add PRD or brief",
          exact: true,
        });
        await expect(control).toBeFocused();
        await expect(control).toBeInViewport();
        expect(await frameScroll(page), "the frame around the column keeps its scroll").toEqual(before);
        if (width > 640) expect((await bar.boundingBox())!.y, "the bar stays").toBe(barTop);
      });

    await test.step("adding a PRD lets it be picked up, and the badge goes", async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const section = page.getByRole("region", { name: "PRD or brief", exact: true });
      await section.getByRole("button", { name: "Add PRD or brief", exact: true }).click();
      const popover = page.getByRole("dialog", { name: "PRD or brief link" });
      await popover.getByRole("textbox", { name: "PRD or brief link" }).fill(LINK);
      await popover.getByRole("button", { name: "Save link", exact: true }).click();
      await expect(section.getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK);
      await expect(section).not.toContainText(NEEDED);
      const pickUp = strip(page).getByRole("button", { name: "Pick up", exact: true });
      await expect(pickUp).toBeEnabled();
      await pickUp.click();
      await expect(strip(page).getByRole("button", { name: "Mark Done", exact: true })).toBeEnabled({
        timeout: 20_000,
      });
      await page.goto("/");
      await expect(row(page, needs)).toBeVisible();
      await expect(badge(page, needs)).toHaveCount(0);
    });
  } finally {
    await workspace.close();
  }
});
