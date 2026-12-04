import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { commandPalette as palette } from "./helpers/command-palette";
import { field, hydrated } from "./command-palette-trust-fixtures";

// command-palette-trust.spec.ts's shortcuts dialog and ⌘K's cut list: A125, A122, the short window, Fix round 5
// and A124.

async function inViewport(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize()!;
  return Boolean(
    box &&
      box.y >= 0 &&
      box.x >= 0 &&
      box.y + box.height <= viewport.height + 0.5 &&
      box.x + box.width <= viewport.width + 0.5,
  );
}

/** The shortcuts dialog's list: its scrolling body, how far it scrolls and the fade at its bottom edge, in px. */
async function shortcutsBody(dialog: Locator) {
  return dialog.evaluate((node) => {
    const body = node.lastElementChild as HTMLElement;
    const fade = parseFloat(getComputedStyle(body).getPropertyValue("--shortcuts-fade")) || 0;
    return { overflow: body.scrollHeight - body.clientHeight, fade, mask: getComputedStyle(body).maskImage };
  });
}

/** The ⌘K palette's list: how far it scrolls and the fade at its bottom edge, in px. */
async function paletteList(page: Page) {
  return palette(page)
    .locator('[role="listbox"]')
    .evaluate((node) => {
      const fade = parseFloat(getComputedStyle(node).getPropertyValue("--palette-fade")) || 0;
      return { overflow: node.scrollHeight - node.clientHeight, fade, mask: getComputedStyle(node).maskImage };
    });
}

/** Space between each label and the next one in the same list, in px: equal whether a label takes one line or two (A125). */
async function rowGaps(dialog: Locator) {
  return dialog.locator("dl").evaluateAll((lists) =>
    lists.flatMap((list) => {
      const labels = [...list.querySelectorAll("dt")].map((label) => label.getBoundingClientRect());
      return labels.slice(1).map((label, index) => Math.round(label.top - labels[index].bottom));
    }),
  );
}

export async function shortcutsEvenAndInstant(page: Page, testInfo: TestInfo) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByText("Palette trust request").first()).toBeVisible();
    await hydrated(page);
    await page.evaluate(() => {
      const w = window as unknown as { __shortcutsFirstFrame?: Promise<string[]> };
      w.__shortcutsFirstFrame = new Promise((resolve) => {
        const check = () => {
          const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((node) =>
            node.textContent?.includes("Keyboard shortcuts"),
          );
          if (!dialog) {
            requestAnimationFrame(check);
            return;
          }
          const overlay = dialog.previousElementSibling as HTMLElement | null;
          resolve([getComputedStyle(dialog).opacity, overlay ? getComputedStyle(overlay).opacity : "1"]);
        };
        requestAnimationFrame(check);
      });
    });
    await page.locator("#lane-main").focus();
    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts", exact: true });
    await expect(dialog).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { __shortcutsFirstFrame: Promise<string[]> }).__shortcutsFirstFrame,
      ),
    ).toEqual(["1", "1"]);
    const gaps = await rowGaps(dialog);
    expect(Math.max(...gaps) - Math.min(...gaps), `row gaps at ${width}px: ${gaps.join(", ")}`).toBeLessThanOrEqual(1);
    // A 900px-tall desktop window holds the whole list, as before Build 4: nothing scrolls, nothing is cut.
    const body = await shortcutsBody(dialog);
    expect(body.overflow, `the list fits at ${width}x900`).toBeLessThanOrEqual(0);
    expect(body.fade, "no fade when nothing is below").toBe(0);
    expect(await inViewport(page, dialog.getByText("Request actions", { exact: true })), "the last row in view").toBe(
      true,
    );
    await testInfo.attach(`shortcuts-${width}`, { body: await page.screenshot(), contentType: "image/png" });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

export async function shortWindowScrollsAndFades(page: Page, testInfo: TestInfo) {
  await page.setViewportSize({ width: 1440, height: 640 });
  await page.goto("/");
  await expect(page.getByText("Palette trust request").first()).toBeVisible();
  await hydrated(page);
  await page.locator("#lane-main").focus();
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts", exact: true });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(500);
  const top = await shortcutsBody(dialog);
  expect(top.overflow, "the list scrolls at 640px tall").toBeGreaterThan(0);
  expect(top.mask, "the bottom edge is masked").toContain("gradient");
  expect(top.fade, "rows fade out at the cut edge").toBeGreaterThan(16);
  await testInfo.attach("shortcuts-1440x640-top", { body: await page.screenshot(), contentType: "image/png" });
  await dialog.evaluate((node) => {
    const body = node.lastElementChild as HTMLElement;
    body.scrollTop = body.scrollHeight;
  });
  await expect
    .poll(async () => (await shortcutsBody(dialog)).fade, { message: "the fade goes once the end is reached" })
    .toBe(0);
  await expect(dialog.getByText("Request actions", { exact: true })).toBeInViewport({ ratio: 1 });
  await testInfo.attach("shortcuts-1440x640-end", { body: await page.screenshot(), contentType: "image/png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
}

export async function paletteListFades(page: Page, testInfo: TestInfo) {
  for (const [colorScheme, reducedMotion] of [
    ["light", "no-preference"],
    ["dark", "reduce"],
  ] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion });
    await page.goto("/");
    await expect(page.getByText("Palette trust request").first()).toBeVisible();
    await hydrated(page);
    await page.locator("#lane-main").focus();
    await page.keyboard.press("Meta+k");
    await expect(field(page)).toBeFocused();
    await page.waitForTimeout(500);
    const top = await paletteList(page);
    expect(top.overflow, "the full list scrolls at 1440x900").toBeGreaterThan(0);
    expect(top.mask, "the bottom edge is masked").toContain("gradient");
    expect(top.fade, `rows fade out at the cut edge (${colorScheme}, ${reducedMotion})`).toBeGreaterThan(16);
    await page.screenshot({ path: testInfo.outputPath(`palette-fade-${colorScheme}.png`) });
    // Walking down with the keys keeps the highlighted row clear of the fade.
    const rows = await palette(page).getByRole("option").count();
    for (let index = 0; index < Math.min(rows - 2, 12); index++) await field(page).press("ArrowDown");
    const clear = await palette(page).evaluate((node) => {
      const list = node.querySelector<HTMLElement>('[role="listbox"]')!,
        row = list.querySelector<HTMLElement>('[aria-selected="true"]')!;
      const fade = parseFloat(getComputedStyle(list).getPropertyValue("--palette-fade")) || 0;
      return list.getBoundingClientRect().bottom - fade - row.getBoundingClientRect().bottom;
    });
    expect(clear, "the highlighted row sits above the fade").toBeGreaterThanOrEqual(-0.5);
    await palette(page)
      .locator('[role="listbox"]')
      .evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
    await expect
      .poll(async () => (await paletteList(page)).fade, { message: "the fade goes once the end is reached" })
      .toBe(0);
    await field(page).fill("impact");
    await expect.poll(async () => (await paletteList(page)).fade, { message: "a list that fits has no fade" }).toBe(0);
    await page.keyboard.press("Escape");
    await expect(palette(page)).toBeHidden();
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
}

export async function phoneShortcutsKeepHeader(page: Page, testInfo: TestInfo) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByText("Palette trust request").first()).toBeVisible();
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await page.locator("#lane-main").focus();
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts", exact: true });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(800);
  const title = dialog.getByRole("heading", { name: "Keyboard shortcuts" });
  const close = dialog.getByRole("button", { name: /^Close/ });
  const scrolled = await dialog.evaluate((node) => {
    let moved = false;
    for (const element of [node, ...node.querySelectorAll<HTMLElement>("*")]) {
      if (element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY)) {
        element.scrollTop = element.scrollHeight;
        moved ||= element.scrollTop > 0;
      }
    }
    return moved;
  });
  expect(scrolled, "the list scrolls").toBe(true);
  await page.waitForTimeout(300);
  expect(await inViewport(page, title), "title in view after scrolling").toBe(true);
  expect(await inViewport(page, close), "close in view after scrolling").toBe(true);
  await expect(dialog.getByText("Submit", { exact: true })).toBeInViewport();
  const gaps = await rowGaps(dialog);
  expect(Math.max(...gaps) - Math.min(...gaps), `row gaps at 390px: ${gaps.join(", ")}`).toBeLessThanOrEqual(1);
  await testInfo.attach("shortcuts-390-scrolled", { body: await page.screenshot(), contentType: "image/png" });
  await close.click();
  await expect(dialog).toBeHidden();
}
