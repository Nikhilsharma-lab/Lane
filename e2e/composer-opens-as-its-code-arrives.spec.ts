import { expect, test } from "@playwright/test";

import { provisionAndSignIn } from "./helpers/auth";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";

// #552: New Request opened just as the composer's form code arrived crashed the workspace with "Maximum update depth
// exceeded". The form's host was made inside a state updater, so React, replaying that updater while the host's
// transition was still pending, made a new host on every render and remounted the form into each one. A slow server
// (Lane Staging) left the code arriving after the page's load; here the form's chunk is held until the launcher is
// ready, and a slower CPU keeps the transition pending when the click lands. 2x to 6x all crashed before the fix.

const CPU_SLOWDOWN = 4;
/** Only the composer's form says this, so it marks the chunk that carries the form. */
const FORM_MARKER = "Request properties and supporting details";

test("New Request opened as the form's code arrives opens the composer, without crashing the workspace", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const user = await createTestUser("composer-code-arrives");
  const context = await browser.newContext();
  const loops: string[] = [];
  try {
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.text().includes("Maximum update depth exceeded")) loops.push(message.text());
    });
    await provisionAndSignIn(page, user, { name: "Composer Owner", workspaceName: "Composer Workspace" });

    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let formChunk: string | null = null;
    await page.route("**/_next/static/chunks/**", async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes(FORM_MARKER)) {
        formChunk = route.request().url();
        await released;
      }
      await route.fulfill({ response, body });
    });
    await page.goto("/intake");
    const launcher = page
      .getByRole("region", { name: "Start a Request" })
      .getByRole("link", { name: "New Request", exact: true });
    await launcher.waitFor();
    // The page's own preload asks for the form once the page has loaded and is idle.
    await expect.poll(() => formChunk, { message: "the form's chunk was asked for, and held" }).not.toBeNull();

    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
    const arrived = page.waitForEvent("requestfinished", (request) => request.url() === formChunk);
    release();
    await arrived;
    await launcher.click();
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

    const title = page.getByRole("textbox", { name: "Request title", exact: true });
    const crashed = page.getByRole("heading", { name: "Workspace unavailable" });
    await expect(title.or(crashed)).toBeVisible();
    await expect(crashed).toHaveCount(0);
    expect(loops).toEqual([]);
    await expect(title).toBeVisible();
  } finally {
    await context.close();
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
