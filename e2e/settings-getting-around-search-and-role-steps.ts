import { expect, type Page } from "@playwright/test";

// settings-getting-around.spec.ts's search and Role steps: D20 twice, D21, D35, D3 and D19.

const settled = (page: Page) => page.waitForLoadState("networkidle");
const searchDialog = (page: Page) => page.getByRole("dialog", { name: "Search settings" });

export async function slashRightAfterLoad(page: Page) {
  // "Right after load" as Build 2's shortcut checks mean it (popups-open-at-once.spec.ts): loaded and idle once.
  await page.addInitScript(() => {
    addEventListener(
      "load",
      () =>
        requestIdleCallback(() => {
          (window as unknown as { firstIdle?: boolean }).firstIdle = true;
        }),
      { once: true },
    );
  });
  await page.goto("/settings/profile", { waitUntil: "load" });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { firstIdle?: boolean }).firstIdle === true))
    .toBe(true);
  // And React has taken over the page (a shortcut listens from then on; before it, no key does anything).
  await expect
    .poll(() =>
      page
        .getByRole("button", { name: /Search settings/ })
        .evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactFiber"))),
    )
    .toBe(true);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("/");
  await expect(searchDialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(searchDialog(page)).toBeHidden();
}

export async function slashBeforeCodeRuns(page: Page) {
  // Hold the page's code (not its styles, which inline scripts wait for) until the key is pressed, so the page
  // is only its HTML and styles when it is. A request the page drops meanwhile can't be continued, and needn't be.
  let release = () => {};
  const pressed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held = async (route: import("@playwright/test").Route) => {
    await pressed;
    await route.continue().catch(() => undefined);
  };
  await page.route("**/_next/static/chunks/*.js", held);
  try {
    await page.goto("/settings/profile", { waitUntil: "domcontentloaded" });
    const trigger = page.getByRole("button", { name: /Search settings/ }).first();
    await expect(trigger).toBeVisible();
    expect(
      await trigger.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactFiber"))),
      "React hasn't taken over yet",
    ).toBe(false);
    await page.keyboard.press("/");
    release();
    await expect(searchDialog(page)).toBeVisible({ timeout: 30_000 });
  } finally {
    release();
    await page.unroute("**/_next/static/chunks/*.js", held);
  }
  await expect(searchDialog(page).getByRole("combobox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(searchDialog(page)).toBeHidden();
}

export async function jumpMarksRow(page: Page) {
  await settled(page);
  for (const [query, target] of [
    ["dark mode", "theme"],
    ["Google", "account-google"],
  ] as const) {
    await page.keyboard.press("/");
    await expect(searchDialog(page)).toBeVisible();
    await page.keyboard.type(query);
    // The wash lasts a moment (it fades by 1.6 s), so it is watched on every frame from the jump on, for 3 s
    // after the row shows: its background as focus arrives, its neighbour's, its own once the wash is over,
    // and whether the focused control (or the row itself) paints the keyboard ring.
    await page.evaluate((id) => {
      const seen = {
        done: false,
        focusInside: false,
        ring: false,
        washed: "",
        neighbour: null as string | null,
        rest: "",
      };
      (window as unknown as { landing: typeof seen }).landing = seen;
      let shown = 0;
      const frame = (now: number) => {
        const node = document.getElementById(id);
        if (node?.checkVisibility()) {
          shown ||= now;
          const background = getComputedStyle(node).backgroundColor;
          const focused = document.activeElement;
          if (focused && node.contains(focused)) {
            if (!seen.focusInside) seen.washed = background;
            seen.focusInside = true;
            const style = getComputedStyle(focused);
            // A row with nothing to focus inside draws its ring as an inset shadow; a control, as Arc's outline.
            if (
              focused === node
                ? style.boxShadow.includes("inset")
                : style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0
            )
              seen.ring = true;
          }
          const sibling = node.previousElementSibling ?? node.nextElementSibling;
          seen.neighbour = sibling && getComputedStyle(sibling).backgroundColor;
          seen.rest = background;
        }
        if (shown && now - shown > 3000) seen.done = true;
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, target);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => (window as unknown as { landing: { done: boolean } }).landing.done, undefined, {
      timeout: 15_000,
    });
    const seen = await page.evaluate(
      () =>
        (
          window as unknown as {
            landing: {
              focusInside: boolean;
              ring: boolean;
              washed: string;
              neighbour: string | null;
              rest: string;
            };
          }
        ).landing,
    );
    expect(seen.focusInside, `focus lands inside #${target}`).toBe(true);
    expect(seen.ring, `the keyboard ring shows in #${target}`).toBe(true);
    // Washed as it lands: unlike its neighbour (Theme's row has none in its group) and unlike itself afterwards.
    expect(seen.washed, `#${target} is washed as it lands`).not.toBe(seen.rest);
    if (seen.neighbour !== null) {
      expect(seen.washed).not.toBe(seen.neighbour);
      expect(seen.rest, `#${target} looks like its neighbour once the wash is over`).toBe(seen.neighbour);
    }
  }
}

export async function mousePickLeavesNoRing(page: Page) {
  await page.goto("/settings/profile");
  await settled(page);
  const trigger = page.locator("#role").getByRole("combobox");
  const saved = (await trigger.textContent())!.trim();
  const other = saved === "Developer" ? "Designer" : "Developer";
  await trigger.click();
  await page.getByRole("option", { name: other }).click();
  await expect(trigger).toHaveText(other);
  await expect
    .poll(() => trigger.evaluate((node) => document.activeElement === node && !node.matches(":focus-visible")))
    .toBe(true);
  // No toast says so: the select is the confirmation (D31).
  await expect(page.getByText("Role changed")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.locator("#role").getByRole("combobox")).toHaveText(other);
}

export async function offlineRoleGoesBack(page: Page) {
  await settled(page);
  const row = page.locator("#role");
  const trigger = row.getByRole("combobox");
  const saved = (await trigger.textContent())!.trim();
  const other = saved === "PM" ? "Designer" : "PM";
  let navigations = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  await page.evaluate(() => {
    (window as unknown as { stillHere: boolean }).stillHere = true;
  });
  await page.context().setOffline(true);
  try {
    await trigger.click();
    await page.getByRole("option", { name: other }).click();
    await expect(row.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(row.getByRole("alert")).toContainText("offline");
    await expect(trigger).toHaveText(saved);
    expect(await page.evaluate(() => (window as unknown as { stillHere?: boolean }).stillHere)).toBe(true);
    expect(new URL(page.url()).pathname).toBe("/settings/profile");
    expect(navigations).toBe(0);
  } finally {
    await page.context().setOffline(false);
  }
  await row.getByRole("button", { name: "Try again" }).click();
  await expect(trigger).toHaveText(other);
  await expect(row.getByRole("button", { name: "Try again" })).toHaveCount(0);
}

export async function phoneStripShowsSection(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/profile?section=billing");
  const nav = page.getByRole("navigation", { name: "Settings" });
  const active = nav.getByRole("link", { name: "Billing" });
  await expect(active).toHaveAttribute("aria-current", "page");
  await expect
    .poll(async () => {
      const [box, item] = await Promise.all([nav.boundingBox(), active.boundingBox()]);
      return !!box && !!item && item.x >= box.x - 1 && item.x + item.width <= box.x + box.width + 1;
    })
    .toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });
}
