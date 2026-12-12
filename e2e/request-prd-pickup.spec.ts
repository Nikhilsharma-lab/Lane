import { expect, test, type Page } from "./helpers/test";

import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";

// #534 (#497): a measured Open Request without a PRD wears "Needs a PRD or brief" on the list (a waiting Guest
// submission wears "Waiting to be taken on" instead), its Pick up is greyed and the Alert under the title says
// "Add a PRD or brief before pickup." (#591), and adding a PRD on the Request page lets it be picked up.

const LINK = "https://docs.google.com/document/d/checkout-prd";
const NEEDS = "Needs a PRD or brief";
const REASON = "Add a PRD or brief before pickup.";

const row = (page: Page, id: string) =>
  page.locator(`[data-request-grid] [data-request-id="${id}"]`).filter({ visible: true });
const badge = (page: Page, id: string) => row(page, id).locator('[data-row-property="needs-prd"]');
const strip = (page: Page) => page.locator('[data-slot="page-strip"] [data-slot="request-lifecycle-actions"]');

test("#534: the list badge, the greyed Pick up and its reason, and a PRD that lets pickup through", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const workspace = await createRoleWorkspace(browser, "PRD pickup", ["admin", "guest"]);
  try {
    const { admin, guest } = workspace.people;
    const page = admin.page;
    const needs = await seedRoleRequest(workspace.orgId, admin, "Checkout asks for the card again");
    const withPrd = await seedRoleRequest(workspace.orgId, admin, "Saved cards survive a failed payment");
    const waiting = await seedRoleRequest(workspace.orgId, guest, "Invoices need a PDF download", {
      guestSubmission: true,
    });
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
      await expect(row(page, waiting).locator('[data-row-property="waiting"]')).toHaveText("Waiting to be taken on");
      await expect(badge(page, waiting)).toHaveCount(0);
    });

    await test.step("its Pick up is greyed and says why", async () => {
      await page.goto(`/requests/${needs}`);
      await expect(page.locator("[data-pickup-blocked]")).toContainText(REASON);
      const pickUp = strip(page).getByRole("button", { name: "Pick up", exact: true });
      await expect(pickUp).toBeDisabled();
      await expect(pickUp).toHaveAccessibleDescription(REASON);
    });

    await test.step("adding a PRD lets it be picked up, and the badge goes", async () => {
      const section = page.getByRole("region", { name: "PRD or brief", exact: true });
      await section.getByRole("button", { name: "Add PRD or brief", exact: true }).click();
      const popover = page.getByRole("dialog", { name: "PRD or brief link" });
      await popover.getByRole("textbox", { name: "PRD or brief link" }).fill(LINK);
      await popover.getByRole("button", { name: "Save link", exact: true }).click();
      await expect(section.getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK);
      await expect(page.locator("[data-pickup-blocked]")).toHaveCount(0);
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
