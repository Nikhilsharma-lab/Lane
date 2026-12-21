import { expect, type Locator } from "@playwright/test";

/**
 * A panel or sheet that slides in has landed: its transform is back to none. Measure its box only after this; on a
 * slow page the box is read mid-slide otherwise (#635's phone sheet: top 766 then, 82 at rest).
 */
export async function settled(panel: Locator) {
  await expect(panel).toBeVisible();
  await expect
    .poll(() => panel.evaluate((element) => getComputedStyle(element).transform))
    .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
}
