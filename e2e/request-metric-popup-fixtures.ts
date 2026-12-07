import { expect, type Locator, type Page } from "@playwright/test";

import { withE2EDatabase } from "./helpers/database";

// The metric popup's specs (#526 desktop, #527 phone) share one seeded library and the way to the composer.

/** A long library, so the list scrolls and Page Down has somewhere to go. */
export const LIBRARY = Array.from({ length: 24 }, (_, index) => ({
  name: `Popup step ${String(index + 1).padStart(2, "0")} completion rate`,
  howCounted: `Share of people who finish popup step ${index + 1}, within the measurement window.`,
}));

export async function seedLibrary(orgId: string, userId: string) {
  await withE2EDatabase(async (sql) => {
    for (const { name, howCounted } of LIBRARY)
      await sql`
        INSERT INTO metric_definitions (org_id, name, unit, how_counted, created_by)
        VALUES (${orgId}, ${name}, 'percent', ${howCounted}, ${userId})
      `;
  });
}

/** The popup's height and its list area's, as laid out (the opening spring moves the box, not the layout). */
export const height = (popup: Locator) =>
  popup.evaluate((element) => {
    const list = element.querySelector('[role="listbox"]')?.parentElement;
    return [(element as HTMLElement).offsetHeight, list?.offsetHeight];
  });

export async function openComposer(page: Page) {
  await page.goto("/");
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
  await page.keyboard.press("c");
  const composer = page.getByRole("dialog", { name: "New Request" });
  await composer.getByRole("radio", { name: "Metric", exact: true }).click();
  return composer;
}
