import { expect, test } from "./helpers/test";

import { cleanupTestWorkspace, provisionTestWorkspace, seedTestRequest } from "./helpers/cleanup";
import { skipUnlessProductionBuild } from "./helpers/production-build";
import { createTestUser, deleteTestUser, signInTestUser } from "./helpers/test-user";
import { addTestMember } from "./helpers/workspaces";

// Increment 6's staging speed check (2026-12-03) measured a layout shift of 0.24 on every cold load of the Requests
// list at 390 px for someone who had just joined: their welcome card (the first-run guide, loaded with next/dynamic)
// blinked to its loading placeholder and back. The sidebar's narrow-screen media query settled with a synchronous
// update right after hydration, and React client-rendered the card's boundary before it had hydrated. It now settles in
// a transition after `load` (useMediaQueryInTransition). 0.1 is the web's "good" CLS.
const CLS_LIMIT = 0.1;
const LOADS = 3;

test("a cold load of the Requests list at 390 px, welcome card on, doesn't shift the layout", async ({ browser }) => {
  skipUnlessProductionBuild(
    "`next dev` preloads the welcome card's code under a file name it never wrote, so the card blinks to its placeholder",
  );
  test.setTimeout(180_000);
  const founder = await createTestUser("home-phone-cls-founder");
  const joiner = await createTestUser("home-phone-cls-joiner");
  const workspaceName = "Lane E2E Phone home";
  try {
    const orgId = await provisionTestWorkspace({
      userId: founder.id,
      email: founder.email,
      name: "Phone Home PM",
      workspaceName,
      role: "pm",
    });
    for (let i = 1; i <= 3; i++) await seedTestRequest(founder.id, `Phone home Request ${i}`);
    await addTestMember(orgId, joiner.id, "member");
    // One visit first, not measured: a server's first render of the card streams its placeholder ahead of it while
    // the server loads the card's code. That is the server warming up; this checks the browser's cold load.
    const warmUp = await browser.newContext();
    try {
      const page = await warmUp.newPage();
      await signInTestUser(page, joiner, orgId);
      await page.goto("/");
      await expect(page.getByRole("heading", { name: `Welcome to ${workspaceName}` })).toBeVisible();
    } finally {
      await warmUp.close();
    }

    const shifts: number[] = [];
    for (let load = 0; load < LOADS; load++) {
      // A fresh context per load: nothing cached, as a phone opening Lane for the day.
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        const page = await context.newPage();
        await signInTestUser(page, joiner, orgId);
        await page.addInitScript(() => {
          const cls = { value: 0 };
          (window as unknown as { __cls: typeof cls }).__cls = cls;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
              if (!entry.hadRecentInput) cls.value += entry.value;
          }).observe({ type: "layout-shift", buffered: true });
        });
        await page.goto("/");
        await expect(page.getByRole("heading", { name: `Welcome to ${workspaceName}` })).toBeVisible();
        await expect(page.locator("[role=row][data-request-id]").first()).toBeVisible();
        // The page strip's Expand sidebar shows once the narrow-screen state has settled.
        await expect(page.getByRole("main").getByRole("button", { name: "Expand sidebar" })).toBeVisible();
        // The card's code and the fonts settle.
        await page.waitForTimeout(1500);
        shifts.push(await page.evaluate(() => (window as unknown as { __cls: { value: number } }).__cls.value));
      } finally {
        await context.close();
      }
    }
    expect(
      shifts.every((value) => value < CLS_LIMIT),
      `CLS per cold load: ${shifts.join(", ")}`,
    ).toBe(true);
  } finally {
    await cleanupTestWorkspace(founder.id);
    await deleteTestUser(joiner.id);
    await deleteTestUser(founder.id);
  }
});
