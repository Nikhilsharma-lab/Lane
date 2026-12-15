import { expect, type Page } from "@playwright/test";

import {
  accountButton,
  expectNothingOpened,
  previewedId,
  sidebar,
  type FrameWalk,
} from "./frame-sidebar-menus-fixtures";

type MenuFrame = { opacity: number; transform: string };
type MenuFrames = { shown: MenuFrame[]; afterClose: number };
type MenuWatch = { painted(): number; arm(): void; stop(): MenuFrames };
const menuWatch = (page: Page) => ({
  painted: () => page.evaluate(() => (window as unknown as { __laneMenuWatch: MenuWatch }).__laneMenuWatch.painted()),
  arm: () => page.evaluate(() => (window as unknown as { __laneMenuWatch: MenuWatch }).__laneMenuWatch.arm()),
  stop: () => page.evaluate(() => (window as unknown as { __laneMenuWatch: MenuWatch }).__laneMenuWatch.stop()),
});

/**
 * A122: records every frame the next menu named `label` is painted on, until it leaves or `stop()`: the lowest
 * opacity of the menu and its items (each multiplied through its ancestors, so a fading layer counts) and the
 * menu's own transform. `arm()` then counts the frames it stays painted after the next key or pointer press.
 */
async function watchMenuFrames(page: Page, label: string) {
  await page.evaluate((label) => {
    const shown: MenuFrame[] = [];
    let closing = false;
    let afterClose = 0;
    let running = true;
    const look = (menu: HTMLElement) => {
      if (!running || !menu.isConnected) return;
      let lowest = 1;
      for (const element of [menu, ...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')]) {
        let opacity = 1;
        for (let node: HTMLElement | null = element; node; node = node.parentElement)
          opacity *= Number(getComputedStyle(node).opacity);
        lowest = Math.min(lowest, opacity);
      }
      const transform = getComputedStyle(menu).transform;
      shown.push({ opacity: lowest, transform: transform === "matrix(1, 0, 0, 1, 0, 0)" ? "none" : transform });
      if (closing) afterClose += 1;
      requestAnimationFrame(() => look(menu));
    };
    // The first frame callback is queued once the menu is added, so it runs after the frame work the app queued
    // while opening it, as the browser does just before painting; each later one stays queued after the app's.
    const observer = new MutationObserver(() => {
      const menu = document.querySelector<HTMLElement>(`[role="menu"][aria-label="${label}"]`);
      if (!menu) return;
      observer.disconnect();
      requestAnimationFrame(() => look(menu));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const press = () => {
      closing = true;
    };
    (window as unknown as { __laneMenuWatch: MenuWatch }).__laneMenuWatch = {
      painted: () => shown.length,
      arm: () => {
        document.addEventListener("keydown", press, { capture: true, once: true });
        document.addEventListener("pointerdown", press, { capture: true, once: true });
      },
      stop: () => {
        running = false;
        observer.disconnect();
        return { shown, afterClose };
      },
    };
  }, label);
}

export async function adminKeepsInviteAndShortcuts({ page }: FrameWalk) {
  await accountButton(page).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Invite and manage members" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Members", exact: true })).toHaveCount(0);
  const shortcuts = menu.getByRole("menuitem", { name: "Keyboard shortcuts" });
  await expect(shortcuts).toBeVisible();
  await expect(shortcuts.locator("kbd")).toHaveText("?");
  await shortcuts.click();
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts", exact: true });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(accountButton(page)).toBeFocused();
}

export async function accountMenuOnlyCloses({ page, title }: FrameWalk) {
  const previewed = await previewedId(page);
  await accountButton(page).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await title.click();
  await expectNothingOpened(page, "/", previewed);
}

export async function projectMenuOnlyCloses({ page, title }: FrameWalk) {
  const previewed = await previewedId(page);
  await sidebar(page).getByRole("link", { name: "Checkout", exact: true }).click({ button: "right" });
  await expect(page.getByRole("menu", { name: "Checkout actions" })).toBeVisible();
  await title.click();
  await expectNothingOpened(page, "/", previewed);
  // A right-click outside opens nothing else either.
  await sidebar(page).getByRole("link", { name: "Checkout", exact: true }).click({ button: "right" });
  await expect(page.getByRole("menu", { name: "Checkout actions" })).toBeVisible();
  await title.click({ button: "right" });
  await expectNothingOpened(page, "/", previewed);
}

export async function projectMenuAtOnce({ page, title }: FrameWalk) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const project = sidebar(page).getByRole("link", { name: "Checkout", exact: true });
  const menu = page.getByRole("menu", { name: "Checkout actions" });
  for (const [how, close] of [
    ["Escape", () => page.keyboard.press("Escape")],
    ["a click outside", () => title.click()],
  ] as const) {
    await watchMenuFrames(page, "Checkout actions");
    await project.click({ button: "right" });
    await expect(menu.getByRole("menuitem", { name: "Open", exact: true })).toBeVisible();
    // The browser paints the menu before it is closed; a close in the same frame would prove nothing.
    await expect.poll(() => menuWatch(page).painted()).toBeGreaterThan(1);
    await menuWatch(page).arm();
    await close();
    await expect(menu).toHaveCount(0);
    const frames = await menuWatch(page).stop();
    expect(frames.shown[0], "its first frame is the whole menu, still").toEqual({ opacity: 1, transform: "none" });
    expect(
      frames.shown.filter((frame) => frame.opacity !== 1 || frame.transform !== "none"),
      `no frame fades or scales, closed by ${how}`,
    ).toEqual([]);
    expect(frames.afterClose, `gone within two frames of ${how}`).toBeLessThanOrEqual(2);
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
}
