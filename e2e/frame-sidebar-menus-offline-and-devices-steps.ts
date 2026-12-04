import { expect, type Browser, type BrowserContextOptions } from "@playwright/test";

import { commandPalette, paletteOption } from "./helpers/command-palette";
import { signInTestUser, type TestUser } from "./helpers/test-user";
import {
  OTHER_WORKSPACE,
  WORKSPACE,
  accountButton,
  expectNothingOpened,
  expectWholeName,
  hydrated,
  row,
  sidebar,
  type FrameWalk,
} from "./frame-sidebar-menus-fixtures";

// frame-sidebar-menus.spec.ts's offline and device steps: A127, A111, the Member's A113 and A15 on a phone and a
// tablet.

const OFFLINE_LINE = /^You.re offline$/;

type Device = { name: string; viewport: { width: number; height: number }; isMobile: boolean };

async function signedIn(browser: Browser, user: TestUser, orgId: string, options: BrowserContextOptions) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await signInTestUser(page, user, orgId);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await hydrated(page);
  return { context, page };
}

export async function offlineMovesKeepPage({ page, context, request }: FrameWalk) {
  // The palette's code loads while online, as it does once a page is idle.
  await page.locator("#lane-main").focus();
  await page.keyboard.press("Meta+k");
  await expect(commandPalette(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(commandPalette(page)).toBeHidden();
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await context.setOffline(true);
  await page.locator("#lane-main").focus();
  await page.keyboard.press("Meta+k");
  const field = commandPalette(page).getByRole("combobox", { name: "Find an action or place" });
  await field.fill("Inbox");
  await paletteOption(page, "Inbox").click();
  await page.waitForTimeout(1_500);
  expect(new URL(page.url()).pathname).toBe("/");
  await page.keyboard.press("Escape");
  await sidebar(page).getByRole("link", { name: "Impact", exact: true }).click();
  await page.waitForTimeout(1_500);
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.getByRole("status").filter({ hasText: OFFLINE_LINE })).toBeVisible();
  await expect(row(page, request.id)).toBeVisible();
}

export async function offlineSwitchStaysUsable({ page, context, testInfo, otherOrgId }: FrameWalk) {
  await accountButton(page).click();
  await page.getByRole("menuitem", { name: "Switch workspace" }).click();
  const workspaces = page.getByRole("menu", { name: "Workspaces" });
  await workspaces.getByRole("menuitemradio", { name: OTHER_WORKSPACE }).click();
  // Curly apostrophes, as in the rest of the menu ("Couldn’t sign out").
  await expect(workspaces.getByRole("alert")).toHaveText(
    "Couldn’t switch workspace. You’re offline, this will work when you’re back.",
    { timeout: 5_000 },
  );
  // Try again is drawn as a button (Arc's secondary button), not as one more plain menu row.
  const retry = workspaces.getByRole("menuitem", { name: "Try again" });
  const look = await retry.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      edge: style.boxShadow,
      fill: style.backgroundColor,
      width: node.getBoundingClientRect().width,
      menu: node.closest("[role=menu]")!.getBoundingClientRect().width,
    };
  });
  expect(look.edge, "Try again has a button's edge").not.toBe("none");
  expect(look.fill, "and a button's fill").not.toBe("rgba(0, 0, 0, 0)");
  expect(look.width, "Try again is sized to its label, not a full-width row").toBeLessThan(look.menu / 2);
  await expect(workspaces.getByRole("menuitemradio", { name: WORKSPACE })).toHaveAttribute("aria-checked", "true");
  // Nothing waits on the switch: the page and sidebar take input again.
  await expect(page.locator("#lane-main")).not.toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#lane-main")).not.toHaveAttribute("inert", /.*/);
  await expect(page.locator("#lane-sidebar")).not.toHaveAttribute("inert", /.*/);
  await page.screenshot({ path: testInfo.outputPath("A111-offline-switch-1440.png") });
  await context.setOffline(false);
  await workspaces.getByRole("menuitem", { name: "Try again" }).click();
  await expect(sidebar(page).getByRole("group", { name: OTHER_WORKSPACE })).toBeVisible({ timeout: 60_000 });
  void otherOrgId;
}

export async function memberSeesMembers({ browser, member, orgId, testInfo }: FrameWalk) {
  const { context: memberContext, page: memberPage } = await signedIn(browser, member!, orgId, {
    viewport: { width: 1440, height: 900 },
  });
  try {
    await expect(accountButton(memberPage)).toBeVisible({ timeout: 60_000 });
    await expectWholeName(memberPage, "Daniel Okafor", testInfo, "member");
    await accountButton(memberPage).click();
    const menu = memberPage.getByRole("menu");
    await expect(menu).toBeVisible();
    await memberPage.screenshot({ path: testInfo.outputPath("A113-member-menu-1440.png") });
    await expect(menu.getByRole("menuitem", { name: "Invite and manage members" })).toHaveCount(0);
    await menu.getByRole("menuitem", { name: "Members", exact: true }).click();
    await memberPage.waitForURL("**/settings/members");
  } finally {
    await memberContext.close();
  }
}

export async function tapBesideNavigation({ browser, admin, orgId, other, testInfo }: FrameWalk, device: Device) {
  const { context: touchContext, page: touchPage } = await signedIn(browser, admin, orgId, {
    viewport: device.viewport,
    hasTouch: true,
    isMobile: device.isMobile,
  });
  try {
    const target = row(touchPage, other.id);
    await expect(target).toBeVisible({ timeout: 60_000 });
    for (const spot of [
      () => target.getByText("Another frame Request"),
      () => target.getByRole("button", { name: /Assignee/ }),
    ]) {
      await touchPage.getByRole("button", { name: "Expand sidebar" }).first().tap();
      await expect(touchPage.locator("#lane-sidebar")).toHaveAttribute("data-peeking", "true");
      // The tap lands beside the peek once it has slid fully in: on a phone it covers the start of each row.
      const panel = touchPage.locator("[data-sidebar-panel]");
      await expect.poll(async () => (await panel.boundingBox())?.x).toBe(0);
      const edge = (await panel.boundingBox())!.width;
      const box = (await spot().boundingBox())!;
      const x = Math.max(box.x + box.width / 2, Math.min(edge + 12, box.x + box.width - 2));
      await touchPage.touchscreen.tap(x, box.y + box.height / 2);
      await expect(touchPage.locator("#lane-sidebar")).not.toHaveAttribute("data-peeking", /.*/);
      await expectNothingOpened(touchPage, "/");
    }
    await touchPage.screenshot({ path: testInfo.outputPath(`A15-after-tap-${device.viewport.width}.png`) });

    if (device.name === "phone") {
      // A122: with motion turned off the phone account sheet is fully there on its first frame.
      await touchPage.emulateMedia({ reducedMotion: "reduce" });
      await touchPage.getByRole("button", { name: "Expand sidebar" }).first().tap();
      await touchPage.evaluate(() => {
        const w = window as unknown as { __laneSheet?: Promise<number> };
        w.__laneSheet = new Promise((resolve) => {
          const observer = new MutationObserver(() => {
            const sheet = document.querySelector<HTMLElement>('[role="menu"]');
            if (!sheet) return;
            observer.disconnect();
            requestAnimationFrame(() => {
              let opacity = 1;
              for (let node: HTMLElement | null = sheet; node; node = node.parentElement)
                opacity *= Number(getComputedStyle(node).opacity);
              resolve(opacity);
            });
          });
          observer.observe(document.body, { childList: true, subtree: true });
        });
      });
      await accountButton(touchPage).tap();
      await expect(touchPage.getByRole("menu")).toBeVisible();
      expect(await touchPage.evaluate(() => (window as unknown as { __laneSheet: Promise<number> }).__laneSheet)).toBe(
        1,
      );
      // Phones get no Keyboard shortcuts item.
      await expect(touchPage.getByRole("menuitem", { name: "Keyboard shortcuts" })).toHaveCount(0);
    }
  } finally {
    await touchContext.close();
  }
}
