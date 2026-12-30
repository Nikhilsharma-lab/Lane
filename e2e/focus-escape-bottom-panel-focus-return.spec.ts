import { expect, test } from "./helpers/test";
import { cleanupTestWorkspace, provisionTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, signInTestUser } from "./helpers/test-user";
import { behaviourReady, dialogBox, openRequest, withWorkspace } from "./focus-escape-bottom-panel-fixtures";
import { chooseBarAction } from "./helpers/bar-more-actions";

// #263 (Build 2.4, spec #256 "Focus, Escape and confirmations" and "Phone bottom panel"): focus moves into what
// opens and back to what opened it, Escape closes only the top layer and asks before dropping typed text, the
// permanent-action confirmation opens on Cancel, and under 640px Lane's dialogs are one bottom panel.

test.describe("#263 focus, Escape and the phone bottom panel", () => {
  test("each shared popup takes focus, opens a confirmation on Cancel and hands focus back (A26, B4, B31, C2-13)", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await withWorkspace(page, "focus-return", async (_user, id) => {
      await openRequest(page, id);
      const strip = page.locator('[data-slot="page-strip"]');

      // B31: the permanent-action confirmation opens on Cancel; Escape hands focus back to More actions, which opened
      // it (#718: Delete Request is in More actions at every width).
      const more = await chooseBarAction(page, "Delete Request", strip);
      const confirm = page.getByRole("dialog", { name: "Delete this Request?", exact: true });
      await expect(confirm.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
      const centred = await dialogBox(confirm);
      expect(Math.abs((centred.left + centred.right) / 2 - centred.width / 2)).toBeLessThan(2);
      expect(centred.bottom).toBeLessThan(centred.height);
      await page.keyboard.press("Escape");
      await expect(confirm).toHaveCount(0);
      await expect(more).toBeFocused();

      // Edit Request: focus goes to its first field, a menu inside closes alone on Escape, then focus returns.
      await chooseBarAction(page, "Edit Request", strip);
      const editor = page.getByRole("dialog", { name: "Edit Request", exact: true });
      await expect(editor.getByRole("textbox").first()).toBeVisible({ timeout: 20_000 });
      await expect
        .poll(() =>
          editor.evaluate(
            (dialog) =>
              dialog.contains(document.activeElement) &&
              document.activeElement?.getAttribute("aria-label") !== "Close dialog",
          ),
        )
        .toBe(true);
      await editor.getByRole("combobox", { name: /^Priority: / }).click();
      const options = page.getByRole("listbox");
      await expect(options).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(options).toHaveCount(0);
      await expect(editor).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(editor).toHaveCount(0);
      await expect(more).toBeFocused();

      // C2-13 and B4: "Is it live?" opens on Not yet; Escape never drops focus on the page.
      const lifecycle = page.locator('[data-slot="request-lifecycle-actions"]:visible');
      await lifecycle.getByRole("button", { name: "Pick up", exact: true }).click();
      await lifecycle.getByRole("button", { name: "Mark Done", exact: true }).click({ timeout: 20_000 });
      const live = page.getByRole("dialog", { name: "Is it live?", exact: true });
      await expect(live).toBeVisible({ timeout: 20_000 });
      await expect(live.getByRole("button", { name: "Not yet", exact: true })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(live).toHaveCount(0);
      await expect
        .poll(() => page.evaluate(() => document.activeElement !== document.body && document.activeElement !== null))
        .toBe(true);

      // A26: saving a view puts focus on the Saved view button that replaces Save view.
      await page.goto("/");
      await behaviourReady(page);
      const save = page.getByRole("button", { name: "Save view", exact: true });
      await save.click();
      const saveDialog = page.getByRole("dialog", { name: "Save view", exact: true });
      const name = saveDialog.getByRole("textbox", { name: "Name" });
      await expect(name).toBeFocused();
      await name.fill("Focus check view");
      await page.keyboard.press("Enter");
      await expect(saveDialog).toHaveCount(0);
      const saved = page.getByRole("button", { name: "Saved view", exact: true });
      await expect(saved).toBeVisible({ timeout: 20_000 });
      await expect(saved).toBeFocused();
      await page.waitForTimeout(1500);
      await expect(saved).toBeFocused();

      // The shortcuts dialog hands focus back to where ? was pressed.
      await saved.focus();
      await page.keyboard.press("Shift+?");
      const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts", exact: true });
      await expect(shortcuts).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(shortcuts).toHaveCount(0);
      await expect(saved).toBeFocused();
    });
  });

  test("the Requests list hands focus back to the row after its menu and after Back (A211, A232)", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await withWorkspace(page, "list-focus", async (_user, id) => {
      await page.goto("/");
      await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
      const row = page.locator(`[role=row][data-request-id="${id}"]`);
      const title = row.locator("a[data-request-title]");
      await title.click({ button: "right" });
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(row).toBeFocused();

      // Enter on the row opens the Request's page (a pointer click previews it at this width).
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/requests/${id}`));
      await expect(page.locator("#request-title")).toBeVisible({ timeout: 30_000 });
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await expect(row).toBeFocused({ timeout: 10_000 });
    });
  });

  test("the first-run guide puts focus on each new step's heading (A210)", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const user = await createTestUser("first-run-focus");
    try {
      const orgId = await provisionTestWorkspace({
        userId: user.id,
        email: user.email,
        name: "Focus Tester",
        workspaceName: "#263 first-run focus",
        freshFirstRun: true,
      });
      await signInTestUser(page, user, orgId);
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
      const guide = page.locator("[data-first-run='first_request']");
      const next = guide.getByRole("button", { name: "Next step", exact: true });
      // #276 (#240): every step behaves the same, Next and Back alike: the new step's heading takes focus, so a
      // screen reader reads the step from its name; Tab carries on to the step's own links and buttons.
      // By role, so only the shown guide's step heading counts: after a key press a second, hidden guide (at step 1)
      // can be in the page too.
      const heading = guide.getByRole("heading", { level: 3 });
      for (const step of [2, 3, 4, 5]) {
        // Pointer and keyboard alike: Enter on Next step moves on as a click does.
        if (step % 2) await next.click();
        else {
          await next.focus();
          await page.keyboard.press("Enter");
        }
        await expect(guide.getByRole("progressbar")).toHaveAccessibleName(new RegExp(`^Step ${step} of 5`));
        await expect(heading).toBeFocused();
        await page.waitForTimeout(500);
        await expect(heading).toBeFocused();
      }
      await guide.getByRole("button", { name: "Back", exact: true }).click();
      await expect(guide.getByRole("progressbar")).toHaveAccessibleName(/^Step 4 of 5/);
      await expect(heading).toBeFocused();
    } finally {
      await cleanupTestWorkspace(user.id);
      await deleteTestUser(user.id);
    }
  });
});
