import { expect, test } from "./helpers/test";

import { provisionAndSignIn } from "./helpers/auth";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { openComposer } from "./request-metric-popup-fixtures";

// #551: Radix gives Escape to the layer it last rendered as the top one. For a moment after the metric popup opened
// over the New Request composer, the composer still had the key: Escape closed the composer and left the popup open
// on its own over the page. Pressed as a person would, it needs a key within ~50 ms of the popup appearing, so this
// presses Escape at the moment the popup joins Radix's layers (its "dismissableLayer.update"), inside that window.

test("#551: Escape right as the metric popup opens closes the popup, not the composer under it", async ({ page }) => {
  test.setTimeout(120_000);
  const user = await createTestUser("popup-escape");
  try {
    await provisionAndSignIn(page, user, { name: "Esme Escape", workspaceName: "Popup escape" });
    await page.addInitScript(() => {
      const armed = window as unknown as { escapeOnMetricPopup?: boolean };
      document.addEventListener("dismissableLayer.update", () => {
        const popup = [...document.querySelectorAll('[role="dialog"]')].find(
          (dialog) => dialog.querySelector("h2")?.textContent === "Choose a metric",
        );
        if (!armed.escapeOnMetricPopup || !popup) return;
        armed.escapeOnMetricPopup = false;
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, composed: true }),
        );
      });
    });
    const composer = await openComposer(page);
    const popup = page.getByRole("dialog", { name: "Choose a metric", exact: true });

    await page.evaluate(() => ((window as unknown as { escapeOnMetricPopup?: boolean }).escapeOnMetricPopup = true));
    await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => (window as { escapeOnMetricPopup?: boolean }).escapeOnMetricPopup))
      .toBe(false);

    await expect(popup).toBeHidden();
    await expect(composer).toBeVisible();
    // And Escape still closes the composer once it is on top again.
    await page.keyboard.press("Escape");
    await expect(composer).toBeHidden();
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
