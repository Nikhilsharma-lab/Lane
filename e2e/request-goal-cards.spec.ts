import { expect, test } from "@playwright/test";

import { provisionAndSignIn } from "./helpers/auth";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { seedMetricDefinitions } from "./helpers/metric-definitions";
import { createTestUser, deleteTestUser } from "./helpers/test-user";

// #525 (#491): the Goal section offers three cards, Metric, Pass/fail check and No measurable impact. Nothing is chosen
// on a new Request, and switching between the cards keeps what was entered under each.

test("#525: no Goal card is preselected, “Choose a goal” shows, and switching cards keeps each card's draft", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const user = await createTestUser("goal-cards");
  try {
    const orgId = await provisionAndSignIn(page, user, { name: "Gia Goalcards", workspaceName: "Goal cards" });
    await seedMetricDefinitions(orgId, user.id);
    await page.goto("/");
    await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
    await page.keyboard.press("c");
    const composer = page.getByRole("dialog", { name: "New Request" });
    const cards = composer.getByRole("radiogroup", { name: "Goal", exact: true });
    const card = (name: string) => cards.getByRole("radio", { name, exact: true });

    await test.step("the three cards show in order with nothing chosen, and labels choose none", async () => {
      await expect(cards.getByRole("radio")).toHaveText([/^Metric/, /^Pass\/fail check/, /^No measurable impact/]);
      for (const name of ["Metric", "Pass/fail check", "No measurable impact"])
        await expect(card(name)).not.toBeChecked();
      await composer.getByRole("button", { name: "Labels", exact: true }).click();
      await page.getByRole("dialog", { name: "Labels", exact: true }).getByRole("checkbox", { name: "Bug" }).click();
      await page.keyboard.press("Escape");
      await expect(composer.getByRole("button", { name: "Labels: Bug", exact: true })).toBeVisible();
      for (const name of ["Metric", "Pass/fail check", "No measurable impact"])
        await expect(card(name)).not.toBeChecked();
    });

    await test.step("sending without a choice says “Choose a goal”", async () => {
      await composer.getByRole("textbox", { name: "Request title", exact: true }).fill("Invoices are hard to find");
      await composer
        .getByRole("textbox", { name: "Description", exact: true })
        .fill("Customers can't find where to download their invoices after an order.");
      await composer.getByRole("button", { name: "Review Request", exact: true }).click();
      await expect(composer.getByText("Choose a goal", { exact: true })).toBeVisible();
      await expect(card("Metric")).toBeFocused();
    });

    await test.step("Metric, then Pass/fail check, then back: each keeps its own goal and shares the rest", async () => {
      await card("Metric").click();
      await expect(composer.getByText("Choose a goal", { exact: true })).toHaveCount(0);
      await expect(composer.getByRole("heading", { name: "Primary metric", exact: true })).toBeVisible();
      await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
      // The library's definition (seeded above), listed above the Standard metric of the same name (#529).
      await page.getByRole("option", { name: "Conversion rate", exact: true }).first().click();
      await composer.getByRole("spinbutton", { name: "Current value", exact: true }).fill("62");
      await composer.getByRole("combobox", { name: "Platform", exact: true }).click();
      await page.getByRole("option", { name: "iOS", exact: true }).click();
      await composer.getByRole("button", { name: "Add guardrail", exact: true }).click();
      await expect(composer.getByRole("region", { name: "Guardrail 1" })).toBeVisible();

      await card("Pass/fail check").click();
      await expect(card("Pass/fail check")).toBeChecked();
      // The check comes first: no "Pass/fail result" heading or hint, and no metric picker.
      await expect(composer.getByText("Pass/fail result", { exact: true })).toHaveCount(0);
      await expect(composer.getByRole("heading", { name: "Primary metric", exact: true })).toHaveCount(0);
      const example = composer.getByRole("combobox", { name: "Choose an example or describe your own" });
      await example.click();
      await page.getByRole("option", { name: "Complete the flow using only a keyboard", exact: true }).click();
      await expect(example).toHaveText("Complete the flow using only a keyboard");
      // Shared: the platform and the guardrail came across.
      await expect(composer.getByRole("combobox", { name: "Platform", exact: true })).toHaveText("iOS");
      await expect(composer.getByRole("region", { name: "Guardrail 1" })).toBeVisible();

      await card("Metric").click();
      await expect(composer.getByRole("combobox", { name: "Metric", exact: true })).toHaveText("Conversion rate");
      await expect(composer.getByRole("spinbutton", { name: "Current value", exact: true })).toHaveValue("62");

      await card("Pass/fail check").click();
      await expect(example).toHaveText("Complete the flow using only a keyboard");
    });

    await test.step("through No measurable impact: its reason is kept, guardrails hide, and the measured goal returns", async () => {
      await card("No measurable impact").click();
      await expect(composer.getByRole("region", { name: "Guardrail 1" })).toHaveCount(0);
      const reason = composer.getByRole("textbox", { name: "Why there is no measurable impact" });
      await reason.fill("A copy change on the invoices page.");
      await card("Metric").click();
      await expect(composer.getByRole("spinbutton", { name: "Current value", exact: true })).toHaveValue("62");
      await card("No measurable impact").click();
      await expect(reason).toHaveValue("A copy change on the invoices page.");
      await card("Pass/fail check").click();
      await expect(composer.getByRole("combobox", { name: "Choose an example or describe your own" })).toHaveText(
        "Complete the flow using only a keyboard",
      );
    });
  } finally {
    await cleanupTestWorkspace(user.id).catch(() => {});
    await deleteTestUser(user.id).catch(() => {});
  }
});
