import { expect, type Locator, type Page } from "@playwright/test";
import { cleanupTestWorkspace, seedTestRequest } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";

const DISCARD = "Discard what you typed?";
export const discardPrompt = (page: Page) => page.getByRole("dialog", { name: DISCARD, exact: true });

export async function withWorkspace(
  page: Page,
  label: string,
  run: (user: TestUser, requestId: string) => Promise<void>,
) {
  const user = await createTestUser(label);
  try {
    await provisionAndSignIn(page, user, { name: "Focus Tester", workspaceName: `#263 ${label}` });
    const { id } = await seedTestRequest(user.id, `${label}: focus and Escape`);
    await run(user, id);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
}

/** Popups and in-page forms take on Lane's behaviour once the page is idle (src/components/popup/load-behaviour.ts). */
// On a phone the panel's own code follows the behaviour (popup-behaviour.tsx); until then a popup is the centred dialog.
export const behaviourReady = async (page: Page) => {
  await expect(page.locator("html[data-popup-behaviour=ready]")).toHaveCount(1, { timeout: 30_000 });
  if (page.viewportSize()!.width < 640)
    await expect(page.locator("html[data-popup-sheet=ready]")).toHaveCount(1, { timeout: 30_000 });
};

export async function openRequest(page: Page, id: string) {
  await page.goto(`/requests/${id}`);
  await expect(page.locator("#request-title")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-slot="request-workspace-keyboard"][data-ready="true"]')).toHaveCount(1);
  await behaviourReady(page);
}

export function dialogBox(locator: Locator) {
  return locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
      width: innerWidth,
      height: innerHeight,
    };
  });
}
