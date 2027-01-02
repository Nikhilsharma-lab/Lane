import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, seedRowIdentityFixtures } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { skipUnlessProductionBuild } from "./helpers/production-build";
import { capturePaintedTheme } from "./theme-parity/capture";
import { contrastRatio } from "./theme-parity/contrast";
import { compareThemes, type KNOWN_EXCEPTIONS, type Mode, type ThemeBaseline } from "./theme-parity/compare";
import { THEME_NAMES } from "./theme-parity/names";

/**
 * Theme parity (spec #87, Seam 1): Lane must paint exactly what it painted
 * before the theme switch, on the sign-in screen, Requests, Request detail,
 * Intake and Settings, in light and dark.
 *
 * Re-record the baseline (only when a visible change is intended), from a production build (#545), with the switches
 * of docs/agents/local-browser-checks.md §7:
 *   LANE_E2E_START=1 LANE_E2E_ALLOW_REMOTE=1 … pnpm theme-parity:record
 */
const BASELINE = path.join(__dirname, "theme-parity", "baseline.json");
const RECORD = process.env.LANE_THEME_PARITY_RECORD === "1";
const MODES: Mode[] = ["light", "dark"];

/**
 * Part 2 (#93): the dark sign-in link must be at least as readable as body text has to be
 * (WCAG AA for body-size text). Before #93 it painted the button plate, about 2.5:1.
 */
const BODY_TEXT_CONTRAST = 4.5;

/** Differences the switch is allowed to make, by name (spec #87, Further Notes). */
const ALLOWED: (keyof typeof KNOWN_EXCEPTIONS)[] = [
  "wide-gamut dark primary",
  "wide-gamut destructive text",
  "pre-Geist fallback font",
  "retired destructive-foreground meaning",
];

/** Sign-in's submit button, there once the page has painted. */
const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in", exact: true });

async function settle(page: Page, mode: Mode) {
  if (mode === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
  else await expect(page.locator("html")).not.toHaveClass(/dark/);
  // The beta bar's stored dismissal (below) is read once React has the page.
  await expect(page.getByRole("region", { name: "Beta", exact: true })).toHaveCount(0);
  await page.addStyleTag({
    content:
      "nextjs-portal { display: none !important; } *, *::before, *::after { transition: none !important; animation: none !important; }",
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

async function record(captured: ThemeBaseline, page: Page, name: string, open: () => Promise<void>) {
  captured[name] = {};
  for (const mode of MODES) {
    await page.emulateMedia({ colorScheme: mode });
    await open();
    await settle(page, mode);
    captured[name][mode] = await capturePaintedTheme(page, THEME_NAMES);
  }
}

test("Lane paints the same theme on every page in light and dark", async ({ browser }) => {
  skipUnlessProductionBuild("`next dev`'s CSS keeps only the sRGB fallback of each wide-gamut colour");
  test.setTimeout(300_000);
  const captured: ThemeBaseline = {};
  const viewport = { width: 1280, height: 800 };

  const signedOut = await browser.newContext({ viewport });
  try {
    const page = await signedOut.newPage();
    await record(captured, page, "sign-in", async () => {
      await page.goto("/login");
      await expect(signInButton(page)).toBeVisible();
    });
    const darkSignIn = captured["sign-in"].dark?.elements;
    const link = darkSignIn?.link?.color ?? "";
    const background = darkSignIn?.body?.["background-color"] ?? "";
    expect(
      contrastRatio(link, background),
      `dark "Forgot password?" link ${link} on ${background}`,
    ).toBeGreaterThanOrEqual(BODY_TEXT_CONTRAST);
  } finally {
    await signedOut.close();
  }

  const signedIn = await browser.newContext({ viewport });
  // #639's beta bar (`arc-announcement:` + BETA_BAR_ID) would be the first `main p` and `main button`; dismissed, the
  // capture keeps sampling each page's own controls, as the baseline records.
  await signedIn.addInitScript(() => window.localStorage.setItem("arc-announcement:lane-beta", "dismissed"));
  const user = await createTestUser("theme-parity");
  try {
    const page = await signedIn.newPage();
    await provisionAndSignIn(page, user, {
      name: "Theme Parity Test",
      workspaceName: "Theme Parity Workspace",
    });
    const { requestId } = await seedRowIdentityFixtures(user.id);

    await record(captured, page, "requests", async () => {
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Requests", exact: true })).toBeVisible();
      // #286 (C7): the list names the seeded Request by its typed title, not its Problem to solve.
      await expect(
        page.getByRole("row", {
          name: /^LAN-\d+, Add a changelog panel to every workspace\. /,
        }),
      ).toBeVisible();
    });
    await record(captured, page, "request-detail", async () => {
      await page.goto(`/requests/${requestId}`);
      await expect(page.getByRole("list", { name: "What happened and what was said" })).toBeVisible();
    });
    await record(captured, page, "intake", async () => {
      await page.goto("/intake");
      await expect(page.getByRole("region", { name: "Start a Request" })).toBeVisible();
    });
    await record(captured, page, "settings", async () => {
      await page.goto("/settings/profile");
      // The loading skeleton also says "Settings"; only the loaded page has this region.
      await expect(page.getByRole("region", { name: "Settings content" })).toBeVisible();
      // #394: the account section's Name field and its Save are the page's first input and submit.
      await expect(page.getByRole("textbox", { name: "Name", exact: true })).toBeVisible();
    });
  } finally {
    await signedIn.close();
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }

  if (RECORD) {
    writeFileSync(BASELINE, `${JSON.stringify(captured, null, 2)}\n`);
    test.info().annotations.push({ type: "theme-parity", description: `recorded ${BASELINE}` });
    return;
  }

  expect(
    existsSync(BASELINE),
    "No theme baseline yet: record it from the pre-switch build with `LANE_E2E_ALLOW_REMOTE=1 pnpm theme-parity:record`",
  ).toBe(true);
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8")) as ThemeBaseline;
  const { failures, excused } = compareThemes(baseline, captured, ALLOWED);
  for (const description of excused) {
    test.info().annotations.push({ type: "allowed difference", description });
  }
  expect(failures, "Painted differently from the recorded baseline").toEqual([]);
});

/**
 * #94: the last-resort error page (global-error) follows the saved light/dark setting.
 *
 * Lane has no way to crash the root layout on purpose, and none may ship. The test instead crashes it from
 * the browser: the root layout's theme provider listens for `storage` events on the "theme" key, so a
 * synthetic event with a value containing a space makes it call classList.add("crash test"), which throws.
 * That error escapes the root layout and Next shows global-error (in development too, under the overlay,
 * which settle() hides). The saved choice in localStorage is untouched, so the error page must paint it.
 */
const ERROR_PAGE_CASES: { saved: "light" | "dark" | "system"; device: Mode; expected: Mode }[] = [
  { saved: "dark", device: "light", expected: "dark" },
  { saved: "light", device: "dark", expected: "light" },
  { saved: "system", device: "dark", expected: "dark" },
  { saved: "system", device: "light", expected: "light" },
];

test("the error page paints the saved light/dark setting", async ({ browser }) => {
  for (const { saved, device, expected } of ERROR_PAGE_CASES) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: device });
    try {
      await context.addInitScript((theme) => localStorage.setItem("theme", theme), saved);
      const page = await context.newPage();
      await page.goto("/login");
      await expect(signInButton(page)).toBeVisible();
      await settle(page, expected);
      const paint = () =>
        page.evaluate(() => ({
          background: getComputedStyle(document.body).backgroundColor,
          text: getComputedStyle(document.body).color,
        }));
      const appPaint = await paint();

      // The form is in the server's HTML, so the first event may come before the theme provider listens.
      await expect(async () => {
        await page.evaluate(() =>
          window.dispatchEvent(new StorageEvent("storage", { key: "theme", newValue: "crash test" })),
        );
        await expect(page.getByRole("heading", { name: "Lane can’t load right now" })).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      await settle(page, expected);
      const html = page.locator("html");
      await expect(html).toHaveAttribute("data-theme", expected);
      await expect(html).toHaveCSS("color-scheme", expected);
      expect(await paint(), `error page with "${saved}" saved on a ${device} device`).toEqual(appPaint);
    } finally {
      await context.close();
    }
  }
});

/**
 * #96: the browser tab colour follows Lane's resolved theme (the saved Profile choice), not only the
 * device setting. The browser uses the first theme-color meta whose media query matches.
 */
test("the tab colour follows the saved light/dark setting", async ({ browser }) => {
  const tabColours = JSON.parse(
    readFileSync(path.join(__dirname, "..", "src", "app", "theme-color.json"), "utf8"),
  ) as Record<Mode, string>;
  for (const { saved, device, expected } of ERROR_PAGE_CASES) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: device });
    try {
      await context.addInitScript((theme) => localStorage.setItem("theme", theme), saved);
      const page = await context.newPage();
      await page.goto("/login");
      await expect(signInButton(page)).toBeVisible();
      await settle(page, expected);
      const tabColour = () =>
        page.evaluate(() => {
          const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
          return metas.find((meta) => !meta.media || matchMedia(meta.media).matches)?.content ?? null;
        });
      await expect
        .poll(tabColour, { message: `tab colour with "${saved}" saved on a ${device} device` })
        .toBe(tabColours[expected]);
    } finally {
      await context.close();
    }
  }
});
