import { expect, test, type Page } from "@playwright/test";
import { behaviourReady, discardPrompt, withWorkspace } from "./focus-escape-bottom-panel-fixtures";

// #263 (Build 2.4, spec #256 "Focus, Escape and confirmations" and "Phone bottom panel"): focus moves into what
// opens and back to what opened it, Escape closes only the top layer and asks before dropping typed text, the
// permanent-action confirmation opens on Cancel, and under 640px Lane's dialogs are one bottom panel.

/**
 * Holds back the popup behaviour's script until `release`, so a test can press Escape or open a popup in the moment
 * right after the page loads, before the behaviour is there. The phone breakpoint is shared with the list's summary,
 * which loads with the page, so the script is found by the name only it exports.
 */
async function holdPopupBehaviour(page: Page) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/_next\/static\/.+\.js(\?.*)?$/, async (route) => {
    const response = await route.fetch().catch(() => null);
    // A fetch the server cut short is simply made again by the page, unheld.
    if (!response) return route.continue().catch(() => undefined);
    const body = await response.text();
    // As first-visit-load-order.spec.ts finds it.
    if (body.includes('"AdaptiveForm"')) await held;
    await route.fulfill({ response, body }).catch(() => undefined);
  });
  return release;
}

test.describe("#263 focus, Escape and the phone bottom panel", () => {
  test("right after the page loads, Escape still asks and popups still open on their first field; Cancel never asks (B2, B4, B31)", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await withWorkspace(page, "escape-early", async (_user, id) => {
      const release = await holdPopupBehaviour(page);
      try {
        // The held script may be one the page's load event waits for.
        await page.goto(`/requests/${id}`, { waitUntil: "domcontentloaded" });
        await expect(page.locator("#request-title")).toBeVisible({ timeout: 30_000 });
        // #279: the Add reviewer popover opens on its search field before the behaviour arrives, and Escape closes it
        // without leaving the page or dropping the question.
        const reviewers = page.locator("#reviewers");
        const add = reviewers.getByRole("button", { name: "Add reviewer", exact: true });
        await add.click();
        const popover = page.getByRole("dialog", { name: "Add reviewer", exact: true });
        const question = popover.getByRole("textbox", { name: "Question (optional)" });
        await question.fill("Asked before the behaviour arrived");
        await expect(page.locator("html[data-popup-behaviour=ready]")).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(popover).toHaveCount(0);
        await expect(add).toBeFocused();
        await add.click();
        await expect(question).toHaveValue("Asked before the behaviour arrived");
        await page.keyboard.press("Escape");
        // Gone, so the next Escape is the confirmation's.
        await expect(popover).toHaveCount(0);
        await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));
        const prompt = discardPrompt(page);

        // B31: the permanent-action confirmation opens on Cancel, never on the ×.
        await page
          .locator('[data-slot="page-strip"]')
          .getByRole("button", { name: "Delete Request", exact: true })
          .click();
        const confirm = page.getByRole("dialog", { name: "Delete this Request?", exact: true });
        await expect(confirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(confirm).toHaveCount(0);

        // A popup with a field opens on it; Escape with typed text asks; Cancel is a deliberate discard and just closes.
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
        await expect(page.locator("html[data-popup-behaviour=ready]")).toHaveCount(0);
        const save = page.getByRole("button", { name: "Save view", exact: true });
        await save.click();
        const saveDialog = page.getByRole("dialog", { name: "Save view", exact: true });
        const name = saveDialog.getByRole("textbox", { name: "Name" });
        await expect(name).toBeFocused();
        await name.fill("Early view");
        await page.keyboard.press("Escape");
        await expect(prompt).toBeVisible();
        await prompt.getByRole("button", { name: "Keep editing", exact: true }).click();
        await expect(name).toHaveValue("Early view");
        await saveDialog.getByRole("button", { name: "Cancel", exact: true }).click();
        await expect(saveDialog).toHaveCount(0);
        await expect(prompt).toHaveCount(0);
      } finally {
        release();
      }

      // Once the behaviour is there: Cancel still just closes, the × still asks.
      await page.goto("/");
      await behaviourReady(page);
      const save = page.getByRole("button", { name: "Save view", exact: true });
      const saveDialog = page.getByRole("dialog", { name: "Save view", exact: true });
      await save.click();
      await saveDialog.getByRole("textbox", { name: "Name" }).fill("Deliberately dropped");
      await saveDialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(saveDialog).toHaveCount(0);
      await expect(discardPrompt(page)).toHaveCount(0);
      await expect(save).toBeFocused();
      await save.click();
      await saveDialog.getByRole("textbox", { name: "Name" }).fill("Asked first");
      await saveDialog.getByRole("button", { name: "Close dialog", exact: true }).click();
      await expect(discardPrompt(page)).toBeVisible();
      await discardPrompt(page).getByRole("button", { name: "Discard", exact: true }).click();
      await expect(saveDialog).toHaveCount(0);
    });
  });
});
