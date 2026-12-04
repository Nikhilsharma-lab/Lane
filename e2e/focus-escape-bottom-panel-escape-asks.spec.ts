import { expect, test, type Page } from "@playwright/test";
import { behaviourReady, discardPrompt, openRequest, withWorkspace } from "./focus-escape-bottom-panel-fixtures";

// #263 (Build 2.4, spec #256 "Focus, Escape and confirmations" and "Phone bottom panel"): focus moves into what
// opens and back to what opened it, Escape closes only the top layer and asks before dropping typed text, the
// permanent-action confirmation opens on Cancel, and under 640px Lane's dialogs are one bottom panel.

async function blurToPage(page: Page) {
  // A click on blank page, which leaves focus on the document: the walk's repro for B2 and C2-1.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
}

test.describe("#263 focus, Escape and the phone bottom panel", () => {
  test("Escape on a Request page form asks before dropping typed text, and just closes it with nothing typed (B2, B3, C2-1)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await withWorkspace(page, "escape-form", async (_user, id) => {
      await openRequest(page, id);
      const reviewers = page.locator("#reviewers");
      const add = reviewers.getByRole("button", { name: "Add reviewer", exact: true });
      // #279: Add reviewer is an Arc popover. Opening it moves focus in, to its search field (B3).
      await add.click();
      const popover = page.getByRole("dialog", { name: "Add reviewer", exact: true });
      await expect(
        popover
          .getByRole("searchbox", { name: "Search people" })
          .or(popover.getByRole("textbox", { name: "Search people" })),
      ).toBeFocused();
      const question = popover.getByRole("textbox", { name: "Question (optional)" });
      await question.fill("Does the empty state read well on a phone?");
      // Escape closes it and hands focus back to its button; the page stays, and nothing typed is lost: the question
      // is still there when it opens again, so there is nothing to ask.
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
      await expect(discardPrompt(page)).toHaveCount(0);
      await expect(add).toBeFocused();
      await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));
      await add.click();
      await expect(question).toHaveValue("Does the empty state read well on a phone?");
      await blurToPage(page);
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));
      const prompt = discardPrompt(page);

      // C2-1 and C2-3: a Journey action's popup (#277). Opening moves focus into it, Cancel hands it back to its button.
      const lifecycle = page.locator('[data-slot="request-lifecycle-actions"]:visible');
      await lifecycle.getByRole("button", { name: "Pick up", exact: true }).click();
      // Wait for the saved pickup before reloading: Mark Done shows at once and is pressable once it is saved (#280).
      await expect(lifecycle.getByRole("button", { name: "Mark Done", exact: true })).toBeEnabled({ timeout: 20_000 });
      await openRequest(page, id);
      const journey = page.getByRole("region", { name: "Journey", exact: true });
      const closeWithout = journey.getByRole("button", { name: /^Close without a result/ });
      await closeWithout.click({ timeout: 20_000 });
      const form = page.getByRole("dialog", { name: "Close without a result", exact: true });
      await expect
        .poll(() =>
          form.evaluate(
            (element) =>
              element.contains(document.activeElement) &&
              document.activeElement?.getAttribute("aria-label") !== "Close dialog",
          ),
        )
        .toBe(true);
      await form.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(form).toHaveCount(0);
      await expect(closeWithout).toBeFocused();

      await closeWithout.click();
      const details = form.getByRole("textbox", { name: "Details (optional)" });
      await details.fill("Measured on the wrong cohort; starting over.");
      await blurToPage(page);
      await page.keyboard.press("Escape");
      await expect(prompt.getByRole("button", { name: "Keep editing", exact: true })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(prompt).toHaveCount(0);
      await expect(details).toHaveValue("Measured on the wrong cohort; starting over.");
      await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));
      await blurToPage(page);
      await page.keyboard.press("Escape");
      await prompt.getByRole("button", { name: "Discard", exact: true }).click();
      await expect(form).toHaveCount(0);
      await expect(closeWithout).toBeFocused();
      await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));
    });
  });

  test("Escape on the Quarter note popup asks before dropping a half-written note", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await withWorkspace(page, "quarter-note", async () => {
      const now = new Date();
      await page.goto(
        `/impact?tab=outcome-report&period=${now.getUTCFullYear()}-q${Math.floor(now.getUTCMonth() / 3) + 1}`,
      );
      await behaviourReady(page);
      const write = page.getByRole("button", { name: /^Write the .+ note$/ });
      await write.click();
      // #283: the editor is a popup now, as the Request page's forms are.
      await expect(page.getByRole("dialog", { name: /^Quarter note, / })).toBeVisible();
      const note = page.getByRole("textbox", { name: /^Quarter note for / });
      await expect(note).toBeFocused({ timeout: 20_000 });
      await note.fill("Checkout errors fell after the redesign.");
      await page.keyboard.press("Escape");
      const prompt = discardPrompt(page);
      await expect(prompt.getByRole("button", { name: "Keep editing", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(prompt).toHaveCount(0);
      await expect(note).toHaveValue("Checkout errors fell after the redesign.");
      await expect(note).toBeFocused();

      await page.keyboard.press("Escape");
      await prompt.getByRole("button", { name: "Discard", exact: true }).click();
      await expect(note).toHaveCount(0);
      await expect(write).toBeFocused();

      // With nothing typed, Escape just closes it.
      await write.click();
      await expect(note).toBeFocused({ timeout: 20_000 });
      await page.keyboard.press("Escape");
      await expect(note).toHaveCount(0);
      await expect(prompt).toHaveCount(0);
      await expect(write).toBeFocused();
    });
  });
});
