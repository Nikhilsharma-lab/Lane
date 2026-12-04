import { expect, type Page } from "@playwright/test";
import {
  commandPalette as palette,
  paletteOption as option,
  runPaletteCommand as run,
} from "./helpers/command-palette";
import { field, hydrated } from "./command-palette-trust-fixtures";

// command-palette-trust.spec.ts's ⌘K steps: A11 to A14, feel idea 11 and what the palette keeps.

const messages = (page: Page) => page.getByRole("region", { name: "Messages (Alt+T)" });

export async function keepsLettersWhileLoading(page: Page) {
  // Every script asked for after the page is drawn arrives late, the palette's own included (it is never in the first load).
  let slow = false;
  await page.route("**/_next/static/chunks/**", async (route) => {
    if (slow) await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue().catch(() => undefined);
  });
  await page.goto("/");
  await expect(page.getByText("Palette trust request").first()).toBeVisible();
  await hydrated(page);
  slow = true;
  await page.locator("#lane-main").focus();
  await page.keyboard.press("Meta+k");
  await page.keyboard.type("closed/j", { delay: 30 });
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("closed/j");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(field(page)).toHaveValue("closed");
  await expect(option(page, "Closed", "Requests")).toBeVisible();
  // C (New Request), / (search) and J (next row) went to the field, not the page.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "New Request" })).toHaveCount(0);
  await expect(page.locator('#lane-main input[type="search"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
  slow = false;
  await page.unroute("**/_next/static/chunks/**");
}

export async function staysOpenThroughPageChange(page: Page) {
  // Impact's page, read-ahead included, waits until released, so the click below starts a page change that hasn't landed.
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const impact = (url: URL) => url.pathname === "/impact";
  await page.route(impact, async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  await page.goto("/");
  await expect(page.getByText("Palette trust request").first()).toBeVisible();
  await hydrated(page);
  await page
    .getByRole("navigation", { name: "Primary navigation" })
    .getByRole("link", { name: "Impact", exact: true })
    .click();
  await page.keyboard.press("Meta+k");
  await expect(field(page)).toBeFocused();
  await page.keyboard.type("inb");
  await expect(field(page)).toHaveValue("inb");
  await expect(page).toHaveURL(/\/$/);
  release();
  await expect(page).toHaveURL(/\/impact$/);
  await expect(page.getByRole("heading", { level: 1, name: "Impact", includeHidden: true })).toBeAttached();
  await page.waitForTimeout(500);
  await expect(palette(page)).toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("inb");
  // The caret sits after the text, so the next letter adds to it.
  await page.keyboard.type("o");
  await expect(field(page)).toHaveValue("inbo");
  await page.unroute(impact);
  // Back, pressed after it opened, is a navigation it didn't start: it closes.
  await page.goBack();
  await expect(palette(page)).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
}

export async function closesOnLaterPageChange(page: Page) {
  await page.locator("#lane-main").focus();
  await page.keyboard.press("Meta+k");
  await expect(field(page)).toBeFocused();
  await page.keyboard.type("imp");
  // Something other than the palette moves the page on (a push, as a redirect after an action makes).
  await page.evaluate(() => {
    (window as unknown as { next: { router: { push: (href: string) => void } } }).next.router.push("/inbox");
  });
  await expect(palette(page)).toBeHidden();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByRole("heading", { level: 1, name: "Inbox", includeHidden: true })).toBeAttached();
  await page.waitForTimeout(500);
  await expect(palette(page)).toBeHidden();
}

export async function impactHasItsOwnEntry(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Palette trust request").first()).toBeVisible();
  await run(page, "Impact");
  await expect(page).toHaveURL(/\/impact$/);
  await expect(page.getByRole("heading", { level: 1, name: "Impact" })).toBeVisible();
}

export async function highlightLoadsAhead(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Palette trust request").first()).toBeVisible();
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  const loads: string[] = [];
  page.on("request", (ahead) => {
    const url = new URL(ahead.url());
    if (url.pathname === "/settings/profile" && url.searchParams.get("section") === "members") loads.push(ahead.url());
  });
  await page.locator("#lane-main").focus();
  await page.keyboard.press("Meta+k");
  await expect(field(page)).toBeFocused();
  // Opening alone loads nothing: only a highlight the person makes does.
  await page.waitForTimeout(500);
  expect(loads).toEqual([]);
  await field(page).fill("members");
  await expect(option(page, "Members", "Settings")).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => loads.length, { timeout: 5_000 }).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
}

export async function copiesShowMessage(page: Page, request: { id: string }) {
  await page.goto(`/requests/${request.id}`);
  await expect(page.getByRole("button", { name: "Pick up", exact: true })).toBeVisible();
  await run(page, "Copy link");
  await expect(messages(page).getByText("Link copied", { exact: true })).toBeVisible();
  await expect(page.getByText("Link copied.", { exact: true }).first()).toBeAttached();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL(`/requests/${request.id}`, page.url()).href,
  );
  await run(page, "Copy code");
  await expect(messages(page).getByText("Code copied", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^[A-Z]+-\d+$/);
}

export async function keepsEntriesAndKeys(page: Page) {
  await page.locator("#lane-main").focus();
  await page.keyboard.press("Meta+k");
  for (const name of ["Pick up", "Change priority…", "Copy link", "Copy code"])
    await expect(option(page, name)).toBeAttached();
  await expect(option(page, "New Request").locator("kbd")).toHaveText(["C"]);
  await expect(option(page, "Keyboard shortcuts").locator("kbd")).toHaveText(["?"]);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
}
