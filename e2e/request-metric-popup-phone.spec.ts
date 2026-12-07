import { expect, test, type Locator, type Page } from "@playwright/test";

import { behaviourReady } from "./focus-escape-bottom-panel-fixtures";
import { provisionAndSignIn } from "./helpers/auth";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { height, LIBRARY, seedLibrary } from "./request-metric-popup-fixtures";

// #527 (#505, prototype variant B, opens=list, actions=pinned): under 640px the metric popup is a second sheet over the
// Request form's sheet, a little shorter so the form shows behind it, one height whatever it holds. It opens on the
// list with the keyboard down; with the keyboard up its content ends where the keyboard starts and the description, the
// count line and the rows' second lines give way. Add's Cancel and primary action stay pinned above the keyboard.
// Back closes it and leaves the Request form as it was.

/** An iPhone keyboard with its suggestion row, as #505's walk used. */
const KEYBOARD = 336;
const TALL_KEYBOARD = 460;

/**
 * Chromium's device emulation has no on-screen keyboard, so the page gets a stand-in visual viewport: a phone's keyboard
 * covers the page without resizing it (Lane sets no interactive-widget), and only the visual viewport shrinks.
 */
function standInKeyboard() {
  let covered = 0;
  const events = new EventTarget();
  const viewport = {
    get width() {
      return document.documentElement.clientWidth;
    },
    get height() {
      return document.documentElement.clientHeight - covered;
    },
    offsetTop: 0,
    offsetLeft: 0,
    get pageTop() {
      return window.scrollY;
    },
    get pageLeft() {
      return window.scrollX;
    },
    scale: 1,
    onresize: null,
    onscroll: null,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  };
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  Object.assign(window, {
    __keyboard(px: number) {
      covered = px;
      events.dispatchEvent(new Event("resize"));
    },
  });
}
const keyboard = (page: Page, px: number) =>
  page.evaluate((value) => (window as unknown as { __keyboard: (px: number) => void }).__keyboard(value), px);

const box = (locator: Locator) =>
  locator.evaluate((element) => {
    const { top, bottom, left, right } = element.getBoundingClientRect();
    return { top, bottom, left, right, width: innerWidth, height: innerHeight };
  });
/** An action is pinned: whole, resting just above where the keyboard starts. */
const pinned = async (action: Locator, keyboardTop: number) => {
  const { top, bottom } = await box(action);
  return bottom <= keyboardTop + 1 && bottom >= keyboardTop - 32 && top >= 0;
};
/** How many rows show whole in the list's scroll area. */
const wholeRows = (list: Locator) =>
  list.evaluate((element) => {
    const area = element.parentElement!.getBoundingClientRect();
    const sight = Math.min(area.bottom, window.visualViewport!.height);
    return [...element.querySelectorAll('[role="option"]')].filter((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return top >= area.top - 1 && bottom <= sight + 1;
    }).length;
  });

test("#527: on a phone the metric popup is a fixed-height second sheet that opens on the list, stays above the keyboard and closes with Back", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(standInKeyboard);
  const user = await createTestUser("metric-phone");
  try {
    const orgId = await provisionAndSignIn(page, user, { name: "Pia Phonepopup", workspaceName: "Metric phone" });
    await seedLibrary(orgId, user.id);
    await page.goto("/");
    await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
    await behaviourReady(page);
    await page.keyboard.press("c");
    const composer = page.getByRole("dialog", { name: "New Request" });
    const title = composer.getByRole("textbox", { name: "Request title" });
    await title.fill("Phone filing keeps its place");
    await composer.getByRole("radio", { name: "Metric", exact: true }).click();
    const field = composer.getByRole("combobox", { name: "Metric", exact: true });
    const popup = page.getByRole("dialog", { name: "Choose a metric", exact: true });
    const search = popup.getByRole("combobox", { name: "Search the Metrics library" });
    const list = popup.getByRole("listbox", { name: "Metrics", exact: true });
    const description = popup.getByText("From your workspace’s Metrics library.", { exact: true });
    const count = popup.getByText(/^\d+ in the Metrics library$/);
    const secondLine = popup.getByText(LIBRARY[0].howCounted, { exact: true });

    await test.step("it opens as a second sheet, shorter than the form's, on the list with focus off the search", async () => {
      await field.click();
      await expect(popup).toBeVisible();
      // Both sheets rest on the bottom edge; the form's top shows above the popup's.
      await expect
        .poll(async () => {
          const [form, sheet] = [await box(composer), await box(popup)];
          return (
            sheet.left <= 1 &&
            sheet.right >= sheet.width - 1 &&
            sheet.bottom >= sheet.height - 1 &&
            form.bottom >= form.height - 1 &&
            sheet.top - form.top >= 24
          );
        })
        .toBe(true);
      await expect(search).not.toBeFocused();
      expect(await popup.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
      await expect(description).toBeVisible();
      await expect(count).toBeVisible();
      await expect(secondLine).toBeVisible();
      // With the keyboard down, 5 or 6 metrics show to browse.
      await expect.poll(() => wholeRows(list)).toBeGreaterThanOrEqual(5);
      // Lane leaves the keyboard covering the page: no interactive-widget.
      expect(await page.locator('meta[name="viewport"]').getAttribute("content")).not.toContain("interactive-widget");
      await page.screenshot({ path: test.info().outputPath("527-list.png") });
    });

    const resting = await height(popup);
    await test.step("its height holds whatever is typed", async () => {
      await search.fill("popup step 1");
      await expect(list.getByRole("option")).toHaveCount(10);
      expect(await height(popup)).toEqual(resting);
      await search.fill("nothing is called this");
      await expect(list.getByRole("option")).toHaveCount(1);
      expect(await height(popup)).toEqual(resting);
      await search.fill("");
    });

    await test.step("with the keyboard up the content ends at its top, and the extras give way", async () => {
      await search.click();
      await expect(search).toBeFocused();
      await keyboard(page, KEYBOARD);
      await expect(description).toBeHidden();
      await expect(count).toBeHidden();
      await expect(secondLine).toBeHidden();
      await expect.poll(async () => (await box(list.locator(".."))).bottom).toBeLessThanOrEqual(844 - KEYBOARD + 1);
      await expect.poll(() => wholeRows(list)).toBeGreaterThanOrEqual(3);
      const typing = await height(popup);
      await search.fill("popup step 1");
      await expect(list.getByRole("option")).toHaveCount(10);
      expect(await height(popup)).toEqual(typing);
      await page.screenshot({ path: test.info().outputPath("527-keyboard.png") });
    });

    await test.step("pressing a row leaves focus in the search until the row is picked", async () => {
      const row = list.getByRole("option", { name: LIBRARY[11].name, exact: true });
      const { left, top } = await box(row);
      await page.mouse.move(left + 40, top + 8);
      await page.mouse.down();
      await expect(search).toBeFocused();
      await page.mouse.up();
      await expect(popup).toBeHidden();
      await keyboard(page, 0);
      await expect(field).toHaveText(LIBRARY[11].name);
    });

    const adding = page.getByRole("dialog", { name: "Add a metric", exact: true });
    await test.step("Add keeps the height, pins its actions above the keyboard and scrolls the field into view", async () => {
      await field.click();
      await search.click();
      await keyboard(page, KEYBOARD);
      await search.fill("Refunds requested");
      const listHeight = await height(popup);
      await list.getByRole("option", { name: "Add “Refunds requested” to the Metrics library" }).click();
      await expect(adding).toBeVisible();
      expect((await height(adding))[0]).toBe(listHeight[0]);
      const cancel = adding.getByRole("button", { name: "Cancel", exact: true });
      // The question cards run past the keyboard; the actions stay on top of it.
      await expect(adding.getByRole("radio", { name: "How many times?" })).toBeVisible();
      const save = adding.getByRole("button", { name: "Add metric", exact: true });
      expect(await pinned(cancel, 844 - KEYBOARD)).toBe(true);
      expect(await pinned(save, 844 - KEYBOARD)).toBe(true);
      await page.screenshot({ path: test.info().outputPath("527-add.png") });
      // #528: the one-page Add at its longest: both answers, the defaults' selects behind Change, then the name.
      await adding.getByRole("radio", { name: "How long?" }).click();
      await adding.getByRole("button", { name: "Change", exact: true }).click();
      const heading = adding.getByRole("heading", { name: "Add a metric" });
      const last = adding.getByRole("textbox", { name: "Name", exact: true });
      const inSight = async () => {
        // Below the sheet's title, and above the pinned actions' bar.
        const [at, above, below] = [await box(last), await box(heading), await box(cancel.locator(".."))];
        return at.top >= above.bottom && at.bottom <= below.top;
      };
      // The keyboard grows (Android's, with its toolbar) while the last field has focus: the field comes back into sight.
      await last.focus();
      await keyboard(page, TALL_KEYBOARD);
      await expect.poll(() => pinned(cancel, 844 - TALL_KEYBOARD)).toBe(true);
      expect(await pinned(save, 844 - TALL_KEYBOARD)).toBe(true);
      await expect.poll(inSight).toBe(true);
      await page.screenshot({ path: test.info().outputPath("527-add-field.png") });
      // Focusing a field the actions cover scrolls it into view too.
      await page.keyboard.press("Shift+Tab");
      await adding.locator("form").evaluate((form) => form.parentElement!.scrollTo({ top: 0 }));
      expect(await inSight()).toBe(false);
      await last.focus();
      await expect.poll(inSight).toBe(true);
      await cancel.click();
      await expect(popup).toBeVisible();
      await expect(search).toHaveValue("Refunds requested");
    });

    await test.step("Back closes the metric sheet and leaves the Request form as it was", async () => {
      await keyboard(page, 0);
      const address = page.url();
      await page.goBack();
      await expect(popup).toHaveCount(0);
      await expect(composer).toBeVisible();
      await expect(title).toHaveValue("Phone filing keeps its place");
      await expect(field).toHaveText(LIBRARY[11].name);
      expect(page.url()).toBe(address);
    });
  } finally {
    await cleanupTestWorkspace(user.id).catch(() => {});
    await deleteTestUser(user.id).catch(() => {});
  }
});
