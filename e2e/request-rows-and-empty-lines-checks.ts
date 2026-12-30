import { expect, type Locator, type Page } from "@playwright/test";

// What the rows spec reads in the browser (request-rows-and-empty-lines-rows.spec.ts).

/** WCAG contrast of an element's text over what is painted behind it (its see-through washes laid over the page). */
export async function textContrast(target: Locator) {
  return target.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const rgba = (colour: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255] as const;
    };
    const layers: (readonly [number, number, number, number])[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const layer = rgba(getComputedStyle(node).backgroundColor);
      if (layer[3] > 0) layers.push(layer);
      if (layer[3] >= 1) break;
    }
    let base: [number, number, number] = [255, 255, 255];
    for (const [r, g, b, a] of layers.reverse())
      base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)];
    const [tr, tg, tb, ta] = rgba(getComputedStyle(element).color);
    const text = [tr * ta + base[0] * (1 - ta), tg * ta + base[1] * (1 - ta), tb * ta + base[2] * (1 - ta)];
    const luminance = (channels: number[]) =>
      channels
        .map((value) => {
          const c = value / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, c, index) => sum + c * [0.2126, 0.7152, 0.0722][index], 0);
    const [light, dark] = [luminance(text), luminance(base)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  });
}

export const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Spec #715 (#717): the status menu's one button, named by its view and its count in words. The one on screen: just
 * after a load, the streamed copy can still be in the page, hidden. */
export const statusButton = (page: Page) =>
  page.getByRole("group", { name: "Request status", exact: true }).filter({ visible: true }).getByRole("button");

/** Chooses a status view from the status menu (each item is its name and count), then waits for the button to say it. */
export async function chooseView(page: Page, name: string) {
  await statusButton(page).click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${escape(name)} \\d+$`) }).click();
  await expect(statusButton(page)).toHaveAccessibleName(new RegExp(`^${escape(name)} \\d+ Requests?$`));
}

/** The ink an empty line's icon draws, beside the muted ink and the success green, read in one evaluate. */
export async function emptyIconInk(state: Locator) {
  return state.evaluate((section) => {
    const probe = document.createElement("span");
    section.append(probe);
    const ink = (token: string) => {
      probe.style.color = `var(${token})`;
      return getComputedStyle(probe).color;
    };
    const inks = { muted: ink("--text-muted"), success: ink("--state-success-icon") };
    probe.remove();
    const icon = section.querySelector("svg");
    return { icon: icon ? getComputedStyle(icon).color : null, ...inks };
  });
}

/** Display's Requester switch, off by default (spec #715): on, so every part that gives way has text to give. */
export async function showRequester(page: Page) {
  await page.getByRole("button", { name: "Display", exact: true }).filter({ visible: true }).click();
  const display = page.getByRole("dialog", { name: "Display Requests" });
  const requester = display.getByRole("button", { name: "Requester", exact: true });
  await expect(requester).toHaveAttribute("aria-pressed", "false");
  await requester.click();
  await expect(requester).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(display).toHaveCount(0);
}

/** Every bordered box a row draws among its parts (spec #715: none), leaving out the checkbox, an avatar's own ring
 * and the dashed circle that stands for nobody. Read in one evaluate (CODING_STANDARDS.md, Browser specs). */
export function borderedChips(page: Page) {
  return page.locator("[data-request-grid] [role='row'][data-request-id]").evaluateAll((rows) =>
    rows.flatMap((element) =>
      [...element.querySelectorAll<HTMLElement>("[role='gridcell']:last-child *")]
        .filter((part) => {
          if (part.closest("[data-nobody], [role='img'], [role='checkbox']")) return false;
          const style = getComputedStyle(part);
          return (
            style.borderTopStyle !== "none" &&
            Number.parseFloat(style.borderTopWidth) > 0 &&
            part.getBoundingClientRect().width > 0
          );
        })
        .map((part) => `${element.getAttribute("data-grid-row")}: ${part.textContent}`),
    ),
  );
}

/** #693: the previewed row's fill differs from a hovered row's, and stays when it is hovered and checked. */
export async function previewedTint(page: Page, previewed: Locator, other: Locator) {
  const fill = (target: Locator) => target.evaluate((element) => getComputedStyle(element).backgroundColor);
  await previewed.locator("[data-request-code]").click();
  await expect(previewed).toHaveAttribute("aria-current", "true");
  await page.mouse.move(0, 0);
  const tint = await fill(previewed);
  expect(tint, "the previewed row is tinted").not.toBe("rgba(0, 0, 0, 0)");
  await other.hover({ position: { x: 4, y: 4 } });
  const hovered = await fill(other);
  expect(hovered, "a hovered row is filled").not.toBe("rgba(0, 0, 0, 0)");
  expect(hovered, "the previewed row is told from a hovered one").not.toBe(tint);
  await previewed.hover({ position: { x: 4, y: 4 } });
  expect(await fill(previewed), "the previewed row keeps its tint when hovered").toBe(tint);
  const checkbox = previewed.getByRole("checkbox");
  await checkbox.check();
  await expect(checkbox).toBeChecked();
  expect(await fill(previewed), "the previewed row keeps its tint when checked").toBe(tint);
  await checkbox.uncheck();
  await page.mouse.move(0, 0);
}
