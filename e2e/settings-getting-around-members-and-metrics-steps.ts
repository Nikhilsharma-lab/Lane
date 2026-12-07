import { expect, type Browser, type Page } from "@playwright/test";

import { signInTestUser, type TestUser } from "./helpers/test-user";

export async function inviteFieldSaysWhatsWrong(page: Page) {
  await page.goto("/settings/members");
  const inviteButton = page.getByRole("button", { name: "Invite people" });
  await expect(inviteButton).toBeEnabled();
  await inviteButton.click();
  const dialog = page.getByRole("dialog", { name: "Invite people" });
  const field = dialog.getByLabel("Email address");
  await expect(field).toBeFocused();
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  // The message is the field's own (D26): it describes the field, which is marked invalid.
  await expect(field).toHaveAccessibleDescription(/Enter an email address\./);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("not-an-email");
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(field).toHaveAccessibleDescription(/Enter a valid email address\./);
  await expect(dialog).toContainText("Guests and Viewers are free.");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(inviteButton).toBeFocused();
  const nav = page.getByRole("navigation", { name: "Settings" });
  await nav.getByRole("link", { name: "Profile" }).click();
  await nav.getByRole("link", { name: "Members" }).click();
  await page.getByRole("button", { name: "Invite people" }).click();
  await expect(page.getByRole("dialog", { name: "Invite people" }).getByLabel("Email address")).toHaveValue(
    "not-an-email",
  );
  await page.getByRole("dialog", { name: "Invite people" }).getByRole("button", { name: "Cancel" }).click();
}

export async function peopleSearchAndRoleGuide(page: Page, member: TestUser | undefined) {
  const people = page.getByRole("list", { name: "People in this workspace" });
  // The whole address: every person a run makes shares how it starts.
  await page.getByRole("searchbox", { name: "Search people" }).fill(member!.email.toUpperCase());
  await expect(people.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search people" }).fill("nobody-like-this");
  await expect(page.getByText("No one matches “nobody-like-this”.")).toBeVisible();
  await page.getByRole("button", { name: "Show everyone" }).click();
  await expect(people.getByRole("listitem")).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("What each role can do", { exact: true }).click();
  const region = page.getByRole("region", { name: "What each role can do" });
  await expect(region.getByRole("table")).toBeVisible();
  expect(await region.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });
}

export async function definitionFromGuide(page: Page) {
  await page.goto("/settings/metrics");
  const item = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: "Trials started", exact: true }) });
  await item.getByRole("button", { name: "Add how it’s counted for Trials started" }).click();
  const dialog = page.getByRole("dialog", { name: "Add how it’s counted" });
  // Asked only what measures in its unit (a count).
  await expect(dialog.getByRole("radio")).toHaveCount(1);
  await dialog.getByRole("radio", { name: "How many times?" }).click();
  await expect(dialog.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Trials started");
  await dialog.getByRole("textbox", { name: "Count one each time" }).fill("A trial is started");
  await expect(dialog.getByText("Counting every time it happens.", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Save definition" }).click();
  await expect(dialog).toBeHidden();
  const counted = "Number of times “A trial is started” happens, repeats included.";
  await expect(item.getByText(counted)).toBeVisible();
  await expect(item.getByRole("button", { name: /Add how it’s counted/ })).toHaveCount(0);
  await expect(item.getByRole("link", { name: "Trials started", exact: true })).toBeFocused();
  // On its page the definition is read-only: shown, with nothing to add and its unit fixed.
  await item.getByRole("link", { name: "Trials started", exact: true }).click();
  const metric = page.getByRole("region", { name: "Trials started", exact: true });
  await expect(metric.getByText("Saved definition", { exact: true })).toBeVisible();
  await expect(metric.getByText(counted)).toBeVisible();
  await expect(metric.getByRole("button", { name: /Add how it’s counted/ })).toHaveCount(0);
  await expect(metric.getByRole("combobox", { name: "Unit" })).toHaveCount(0);
  await expect(metric.getByRole("textbox", { name: "Name" })).toBeEditable();
}

export async function addMetricFromStandardMetrics(page: Page) {
  await page.goto("/settings/metrics");
  const add = page.getByRole("button", { name: "Add metric" });
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Add metric" });
  // #529: it opens on the seven Standard metrics, then "Describe your own".
  await expect(dialog.getByText("Pick the closest standard metric, or describe your own.")).toBeVisible();
  const starts = dialog.getByRole("listitem").getByRole("button");
  await expect(starts).toHaveCount(8);
  await expect(starts.first()).toHaveAccessibleName("Task completion rate How many people who start a task finish it.");
  await expect(starts.last()).toHaveAccessibleName("Describe your own A few questions about what to count.");
  // A Standard metric asks its question, with Back to the list.
  await dialog.getByRole("button", { name: /^Conversion rate/ }).click();
  const conversion = page.getByRole("dialog", { name: "Conversion rate" });
  await conversion.getByRole("textbox", { name: "First step" }).fill("Pricing page");
  await conversion.getByRole("textbox", { name: "Step you want them to reach" }).fill("Trial started");
  await expect(conversion.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
    "Pricing page to trial started conversion rate",
  );
  await conversion.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByRole("button", { name: /^Conversion rate/ })).toBeFocused();
  // #528: "Describe your own" is one page, so there is no step to go back to, only Back to the Standard metrics.
  await dialog.getByRole("button", { name: /^Describe your own/ }).click();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Add metric" })).toBeVisible();
  await dialog.getByRole("radio", { name: "How many times?" }).click();
  await expect(dialog.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByRole("button", { name: /^Describe your own/ })).toBeFocused();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
}

export async function archiveAndUndo(page: Page) {
  await page.getByRole("link", { name: "Conversion rate", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Conversion rate", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Archive metric" }).click();
  const message = page.getByRole("region", { name: /^Messages/ });
  await expect(message.getByText("Metric archived")).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore metric" })).toBeVisible();
  await message.getByRole("button", { name: "Undo" }).click();
  await expect(message.getByText("Metric restored")).toBeVisible();
  await expect(page.getByRole("button", { name: "Archive metric" })).toBeVisible();
}

export async function mergeConfirmation(page: Page) {
  await page.getByRole("combobox", { name: "Merge with" }).click();
  await page.getByRole("option", { name: "Feature adoption rate" }).click();
  await page.getByRole("button", { name: "Review merge" }).click();
  const confirm = page.getByRole("dialog", { name: "Merge Feature adoption rate into Conversion rate?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(confirm.getByRole("button", { name: "Merge metrics" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("button", { name: "Review merge" })).toBeFocused();
}

export async function memberToldWhoFor(browser: Browser, member: TestUser | undefined, orgId: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  try {
    const memberPage = await context.newPage();
    await memberPage.goto("/login", { timeout: 120_000 });
    await signInTestUser(memberPage, member!, orgId);
    await memberPage.goto("/settings/profile?section=billing");
    await expect(memberPage.getByText("Billing is for Admins of this workspace.")).toBeVisible();
    await expect(memberPage.getByRole("heading", { name: "Profile", level: 2 })).toBeVisible();
    await memberPage.goto("/settings/metrics");
    await memberPage.getByRole("link", { name: "Conversion rate", exact: true }).click();
    await expect(memberPage.getByText("Only Admins can archive or merge metrics.")).toBeVisible();
    await expect(memberPage.getByRole("button", { name: "Archive metric" })).toHaveCount(0);
  } finally {
    await context.close();
  }
}
