import { expect, test } from "./helpers/test";
import { streamedIn } from "./helpers/streamed";
import {
  behaviourReady,
  dialogBox,
  discardPrompt,
  openRequest,
  withWorkspace,
} from "./focus-escape-bottom-panel-fixtures";

// #263 (Build 2.4, spec #256 "Focus, Escape and confirmations" and "Phone bottom panel"): focus moves into what
// opens and back to what opened it, Escape closes only the top layer and asks before dropping typed text, the
// permanent-action confirmation opens on Cancel, and under 640px Lane's dialogs are one bottom panel.

test.describe("#263 focus, Escape and the phone bottom panel", () => {
  test("under 640px a dialog is a bottom panel that keeps focus and closes with Back or Close", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await withWorkspace(page, "bottom-panel", async (_user, id) => {
      await openRequest(page, id);
      // #718: Delete Request is in the bar's More actions (at every width), and focus goes back to that button.
      const more = page.locator('[data-slot="page-strip"]').getByRole("button", { name: "More actions", exact: true });
      const openDelete = async () => {
        await more.click();
        await page.getByRole("menuitem", { name: "Delete Request", exact: true }).click();
      };
      await openDelete();
      const panel = page.getByRole("dialog", { name: "Delete this Request?", exact: true });
      await expect(panel.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
      // A bottom panel: full width, resting on the bottom edge.
      await expect
        .poll(async () => {
          const box = await dialogBox(panel);
          return box.left <= 1 && box.right >= box.width - 1 && box.bottom >= box.height - 1;
        })
        .toBe(true);
      // Taps inside the panel are at least 44px.
      for (const button of await panel.getByRole("button").all()) {
        const label = await button.getAttribute("aria-label");
        if (label?.endsWith("sheet")) continue; // The grabber.
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      // Focus stays inside while tabbing.
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        expect(await panel.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
      }
      // Back closes the panel and stays on the Request.
      await page.goBack();
      await expect(panel).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));
      await expect(page.locator("#request-title")).toBeVisible();
      await expect(more).toBeFocused();
      // Its close button closes it too, and Back afterwards leaves the Request as before.
      await openDelete();
      await expect(panel).toBeVisible();
      await panel.getByRole("button", { name: "Close", exact: true }).click();
      await expect(panel).toHaveCount(0);
      await expect(more).toBeFocused();

      // The phone side panel (#635, once the Properties panel) is the same bottom panel.
      await page.getByRole("button", { name: "Show details", exact: true }).click();
      const properties = page.getByRole("dialog", { name: "Details", exact: true });
      await expect(properties).toBeVisible();
      await expect
        .poll(async () => {
          const box = await dialogBox(properties);
          return box.left <= 1 && box.bottom >= box.height - 1;
        })
        .toBe(true);
      await page.goBack();
      await expect(properties).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));

      // A panel holding typed text asks before Back drops it.
      await page.goto("/");
      await behaviourReady(page);
      await page.getByRole("button", { name: "Save view", exact: true }).click();
      const saveDialog = page.getByRole("dialog", { name: "Save view", exact: true });
      await saveDialog.getByRole("textbox", { name: "Name" }).fill("Phone view");
      await page.goBack();
      const prompt = discardPrompt(page);
      await expect(prompt).toBeVisible();
      await expect(prompt.getByRole("button", { name: "Keep editing", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(prompt).toHaveCount(0);
      await expect(saveDialog.getByRole("textbox", { name: "Name" })).toHaveValue("Phone view");
      await expect(page).toHaveURL(/\/$/);
      await page.keyboard.press("Escape");
      await discardPrompt(page).getByRole("button", { name: "Discard", exact: true }).click();
      await expect(saveDialog).toHaveCount(0);

      // A panel whose action moves to another page lands there: deleting the Request opens the list.
      await openRequest(page, id);
      await page.locator('[data-slot="page-strip"]').getByRole("button", { name: "More actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Delete Request", exact: true }).click();
      await page
        .getByRole("dialog", { name: "Delete this Request?", exact: true })
        .getByRole("button", { name: "Delete Request", exact: true })
        .click();
      await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
      await page.waitForTimeout(1000);
      await expect(page).toHaveURL(/\/$/);
    });
  });

  test("on a phone the New Request composer is the bottom panel, and Escape asks before dropping typed text (#285)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await withWorkspace(page, "composer-panel", async () => {
      await page.goto("/intake");
      await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
      await behaviourReady(page);
      // #285 (C23): /intake's launcher says New Request, as every other way to start one does.
      await streamedIn(page);
      const launcher = page.locator("[data-intake-launcher]");
      await expect(launcher).toHaveAccessibleName("New Request");
      await launcher.click();
      const composer = page.getByRole("dialog", { name: "New Request", exact: true });
      const title = composer.getByRole("textbox", { name: "Request title" });
      await expect(title).toBeFocused({ timeout: 20_000 });
      await expect
        .poll(async () => {
          const box = await dialogBox(composer);
          return box.left <= 1 && box.right >= box.width - 1 && box.bottom >= box.height - 1;
        })
        .toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Escape with typed text asks first; Keep editing keeps every character and the place.
      await title.pressSequentially("Phone filing asks first");
      await page.keyboard.press("Escape");
      const prompt = discardPrompt(page);
      await expect(prompt).toBeVisible();
      await expect(prompt.getByRole("button", { name: "Keep editing", exact: true })).toBeFocused();
      await prompt.getByRole("button", { name: "Keep editing", exact: true }).click();
      await expect(prompt).toHaveCount(0);
      await expect(composer).toBeVisible();
      await expect(title).toHaveValue("Phone filing asks first");
      await expect(title).toBeFocused();
      // Discard closes it, focus goes back to the launcher, and the next New Request starts empty.
      await page.keyboard.press("Escape");
      await prompt.getByRole("button", { name: "Discard", exact: true }).click();
      await expect(composer).toHaveCount(0);
      await expect(launcher).toBeFocused();
      await launcher.click();
      await expect(title).toHaveValue("");
      await page.keyboard.press("Escape");
      await expect(composer).toHaveCount(0);
      // Spec story 29: the tab-only draft stays as the backup, so a mistaken Discard comes back as any kept draft does.
      await page.reload();
      await expect(title).toHaveValue("Phone filing asks first", { timeout: 30_000 });
      await expect(page.getByText("Your unsaved Request was restored.")).toBeAttached();
    });
  });
});
