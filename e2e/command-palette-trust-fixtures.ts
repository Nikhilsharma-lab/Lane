import type { Page } from "@playwright/test";
import { commandPalette as palette } from "./helpers/command-palette";

// Shared by command-palette-trust.spec.ts's step modules.

export const field = (page: Page) => palette(page).getByRole("combobox", { name: "Find an action or place" });

/** React has hydrated the shell, so the page's own keys are listening. */
export async function hydrated(page: Page) {
  await page.waitForFunction(
    () => {
      const main = document.querySelector("#lane-main");
      return Boolean(main && Object.keys(main).some((key) => key.startsWith("__reactFiber")));
    },
    undefined,
    { timeout: 60_000 },
  );
}
