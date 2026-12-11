import { expect, test, type Locator, type Page } from "./helpers/test";

import { provisionAndSignIn } from "./helpers/auth";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { openComposer } from "./request-metric-popup-fixtures";

// #551: Radix listened for Escape only on the layer it last rendered as the top one. For a moment after a popup or a
// picker opened over the New Request composer, the composer still had the key: Escape closed the composer (and left
// the metric popup open on its own over the page). patches/@radix-ui__react-dismissable-layer@*.patch makes the layer
// on top when the key arrives take it. Pressed as a person would, the window is under ~50 ms, so these press Escape at
// the moment the new layer joins Radix's layers (its "dismissableLayer.update").

/** Arms one Escape, sent from inside Radix's update as soon as an element matching `selector` is a layer. */
async function escapeAsItOpens(page: Page, selector: string) {
  await page.evaluate((target) => ((window as { escapeOn?: string | null }).escapeOn = target), selector);
}
const escapeSent = (page: Page) =>
  expect.poll(() => page.evaluate(() => (window as { escapeOn?: string | null }).escapeOn)).toBeNull();

async function openArmedComposer(page: Page, name: string) {
  const user = await createTestUser("popup-escape");
  await provisionAndSignIn(page, user, { name, workspaceName: "Popup escape" });
  await page.addInitScript(() => {
    const armed = window as { escapeOn?: string | null };
    document.addEventListener("dismissableLayer.update", () => {
      if (!armed.escapeOn || !document.querySelector(armed.escapeOn)) return;
      armed.escapeOn = null;
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, composed: true }),
      );
    });
  });
  return { user, composer: await openComposer(page) };
}

async function composerStillCloses(page: Page, composer: Locator) {
  await expect(composer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(composer).toBeHidden();
}

test("#551: Escape right as the metric popup opens closes the popup, not the composer under it", async ({ page }) => {
  test.setTimeout(120_000);
  const { user, composer } = await openArmedComposer(page, "Esme Escape");
  try {
    const popup = page.getByRole("dialog", { name: "Choose a metric", exact: true });
    await escapeAsItOpens(page, '[role="listbox"][aria-label="Metrics"]');
    await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
    await escapeSent(page);
    await expect(popup).toBeHidden();
    await composerStillCloses(page, composer);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

test("#551: Escape right as a property picker opens closes the picker, not the composer under it", async ({ page }) => {
  test.setTimeout(120_000);
  const { user, composer } = await openArmedComposer(page, "Pia Picker");
  try {
    const picker = page.locator("[data-lane-request-property-popover]");
    await escapeAsItOpens(page, "[data-lane-request-property-popover]");
    await composer.getByRole("button", { name: "Project", exact: true }).click();
    await escapeSent(page);
    await expect(picker).toBeHidden();
    await composerStillCloses(page, composer);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
