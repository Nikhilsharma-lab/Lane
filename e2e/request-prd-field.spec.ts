import { expect, test, type Page } from "@playwright/test";

import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";

// #532 (#496): the "PRD or brief" field sits under the Goal cards for a Metric or a Pass/fail check only, with its hint
// and its own button. No measurable impact hides it and keeps the link. A Guest's form has it without the hint. The
// Request page asks the Requester for one on an Open, measured Request.

const LINK = "https://docs.google.com/document/d/invoices-prd";
const HINT = "Needed before this can be picked up. A file or a link.";

async function openComposer(page: Page) {
  await page.goto("/");
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
  await page.keyboard.press("c");
  return page.getByRole("dialog", { name: "New Request" });
}

test("#532: the PRD field shows only for measured goals, keeps its link, and the Request page asks for one", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const workspace = await createRoleWorkspace(browser, "PRD field", ["admin", "guest"]);
  try {
    const { admin, guest } = workspace.people;
    const composer = await openComposer(admin.page);
    const cards = composer.getByRole("radiogroup", { name: "Goal", exact: true });
    const card = (name: string) => cards.getByRole("radio", { name, exact: true });
    const field = composer.getByRole("group", { name: "PRD or brief", exact: true });

    await test.step("no field until a measured card is chosen; then the hint and its own button", async () => {
      await expect(field).toHaveCount(0);
      await card("Metric").click();
      await expect(field).toBeVisible();
      await expect(field).toContainText(HINT);
      await expect(field.getByRole("button", { name: "Add PRD or brief", exact: true })).toBeVisible();
      // Its own button: Add link and Attach files stay where they were, outside the field.
      await expect(field.getByRole("button", { name: "Add link", exact: true })).toHaveCount(0);
      await expect(field.getByRole("button", { name: "Attach files", exact: true })).toHaveCount(0);
      await expect(composer.getByRole("button", { name: "Add link", exact: true })).toBeVisible();
    });

    await test.step("an https link is added and shows its domain", async () => {
      await field.getByRole("button", { name: "Add PRD or brief", exact: true }).click();
      const popover = admin.page.getByRole("dialog", { name: "PRD or brief link" });
      const input = popover.getByRole("textbox", { name: "PRD or brief link" });
      await input.fill("http://docs.google.com/insecure");
      await popover.getByRole("button", { name: "Save link", exact: true }).click();
      await expect(popover).toContainText("Enter a complete link, including https://");
      await input.fill(LINK);
      await popover.getByRole("button", { name: "Save link", exact: true }).click();
      await expect(popover).toBeHidden();
      await expect(field.getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK);
    });

    await test.step("Pass/fail check keeps it; No measurable impact hides it; back again, it's still there", async () => {
      await card("Pass/fail check").click();
      await expect(field.getByRole("link", { name: /docs\.google\.com/ })).toBeVisible();
      await card("No measurable impact").click();
      await expect(field).toHaveCount(0);
      await card("Metric").click();
      await expect(field.getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK);
    });

    await test.step("a Guest's form has the same field, without the hint", async () => {
      const guestComposer = await openComposer(guest.page);
      const guestField = guestComposer.getByRole("group", { name: "PRD or brief", exact: true });
      await expect(guestField).toBeVisible();
      await expect(guestField.getByRole("button", { name: "Add PRD or brief", exact: true })).toBeVisible();
      await expect(guestField).not.toContainText(HINT);
    });

    await test.step("the Request page asks the Requester for one, and shows the link once added", async () => {
      const id = await seedRoleRequest(workspace.orgId, admin, "Checkout asks for the card again");
      await admin.page.goto(`/requests/${id}`);
      const section = admin.page.getByRole("region", { name: "PRD or brief", exact: true });
      await expect(section).toContainText("Needed before this can be picked up.");
      await section.getByRole("button", { name: "Add PRD or brief", exact: true }).click();
      const popover = admin.page.getByRole("dialog", { name: "PRD or brief link" });
      await popover.getByRole("textbox", { name: "PRD or brief link" }).fill(LINK);
      await popover.getByRole("button", { name: "Save link", exact: true }).click();
      await expect(section.getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK);
      await expect(section).not.toContainText("Needed before this can be picked up.");
    });
  } finally {
    await workspace.close();
  }
});
