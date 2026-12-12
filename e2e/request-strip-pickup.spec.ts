import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";

import { cleanupTestWorkspace, e2eDatabase } from "./helpers/cleanup";
import { answerIsItLive } from "./helpers/journey";
import { runningActionManifestPath } from "./helpers/server-action-identity";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";

/**
 * #280: the strip's Pick up and Mark Done show the next state at once (first change within 0.1s), the new button
 * can't be pressed until the move is confirmed and looks busy only past the placeholder delay, and a refusal rolls
 * back with a message. A greyed Pick up says why in visible text (B19), in an Alert under the title (#591).
 */

const goal = (current: number | null) => ({
  kind: "measurement",
  version: 4,
  primary: { key: "conversion", name: "", unit: "percent", current, target: 80, noBaseline: false, check: "" },
  measurement: {
    audience: "all",
    audienceName: "",
    platform: "all",
    platformName: "",
    windowDays: 30,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [],
});

const strip = (page: Page) => page.locator('[data-slot="page-strip"] [data-slot="request-lifecycle-actions"]');
const toasts = (page: Page) => page.getByRole("region", { name: /^Messages/ });

async function seedRequest(orgId: string, userId: string, title: string, current: number | null) {
  const sql = e2eDatabase();
  try {
    const id = randomUUID();
    // #534: with a PRD, so only the plan decides whether it can be picked up.
    await sql`INSERT INTO requests ${sql({ id, org_id: orgId, title, description: "Returning customers give up when checkout asks for their card again.", created_by: userId, expected_impact: sql.json(goal(current)), prd_url: "https://docs.example.test/prd" })}`;
    return id;
  } finally {
    await sql.end();
  }
}

/** The compiled id of one of the moves in the app this checkout's Playwright config launched. */
async function moveActionId(exportedName: "pickUpRequest" | "markDone") {
  const manifest: { node: Record<string, { filename?: string; exportedName?: string }> } = JSON.parse(
    await readFile(runningActionManifestPath(), "utf8"),
  );
  const [id] =
    Object.entries(manifest.node).find(
      ([, item]) => item.filename === "src/app/(app)/requests/[id]/actions.ts" && item.exportedName === exportedName,
    ) ?? [];
  if (!id) throw new Error(`No compiled ${exportedName}`);
  return id;
}

/** Holds this Request's next `move` until `release`, then fails it as a lost response would. The page's own reads
 * (the Journey, Iterations) are server actions too, so only the move's compiled id is held. */
async function holdNextAction(page: Page, requestId: string, move: "pickUpRequest" | "markDone") {
  const action = await moveActionId(move);
  const path = `**/requests/${requestId}**`;
  const released = Promise.withResolvers<void>();
  const seen = Promise.withResolvers<void>();
  const failed = Promise.withResolvers<void>();
  let count = 0;
  await page.route(path, async (route) => {
    if (route.request().method() !== "POST" || route.request().headers()["next-action"] !== action)
      return route.fallback();
    count++;
    if (count > 1) return route.fallback();
    seen.resolve();
    await released.promise;
    await route.abort("failed");
    failed.resolve();
  });
  // Its route stays, passing everything on: taking a route off can lose a request the page sends that moment (helpers/action-response.ts). After a refusal the page refreshes at once, and a lost refresh holds back the next move.
  return {
    seen: seen.promise,
    count: () => count,
    async release() {
      released.resolve();
      await failed.promise;
    },
  };
}

/**
 * Presses `from` and reports, from the page's own clock, how long the strip took to stop showing it and what it
 * showed first: the next button's label and its busy and unavailable states, or nothing.
 */
async function pressAndWatch(page: Page, from: string) {
  return strip(page).evaluate(
    (slot, from) =>
      new Promise<{ ms: number; next: string | null; busy: string | null; disabled: string | null }>((resolve) => {
        const button = [...slot.querySelectorAll("button")].find((item) => item.textContent?.trim() === from)!;
        const host = slot.closest('[data-slot="page-strip"]')!;
        let start = 0;
        const read = () => {
          const shown = host.querySelector<HTMLButtonElement>('[data-slot="request-lifecycle-actions"] button');
          if (shown?.textContent?.trim() === from) return false;
          observer.disconnect();
          resolve({
            ms: performance.now() - start,
            next: shown?.textContent?.trim() ?? null,
            busy: shown?.getAttribute("aria-busy") ?? null,
            disabled: shown?.getAttribute("aria-disabled") ?? null,
          });
          return true;
        };
        const observer = new MutationObserver(read);
        observer.observe(host, { subtree: true, childList: true, characterData: true, attributes: true });
        start = performance.now();
        button.click();
        read();
      }),
    from,
  );
}

test("a greyed Pick up says why in an Alert under the title, not only on hover (B19, #591)", async ({ page }, info) => {
  test.setTimeout(180_000);
  let user: TestUser | undefined;
  try {
    user = await createTestUser("strip-reason");
    const orgId = await provisionAndSignIn(page, user, { name: "Strip Reason", workspaceName: "Strip reason" });
    const id = await seedRequest(orgId, user.id, "Card details survive a failed payment", null);
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/requests/${id}`);
      const pickUp = strip(page).getByRole("button", { name: "Pick up", exact: true });
      await expect(pickUp).toBeDisabled();
      await expect(pickUp).toHaveAccessibleDescription("Add the metric’s current value before pickup.");
      const alert = page.locator("[data-pickup-blocked]");
      await expect(alert).toContainText("Can’t pick up yet");
      await expect(alert).toContainText("Add the metric’s current value before pickup.");
      // Its own line, under the title, as wide as the column.
      const title = (await page.locator("#request-title").boundingBox())!;
      const box = (await alert.boundingBox())!;
      expect(box.y, `the Alert sits under the title at ${width}px`).toBeGreaterThan(title.y + title.height - 1);
      expect(box.width, `the Alert takes the column's width at ${width}px`).toBeGreaterThan(title.width - 1);
      // Nothing in the strip is pushed past the screen's edge.
      const edge = await page
        .locator('[data-slot="page-strip"]')
        .first()
        .evaluate((element) => ({ scroll: element.scrollWidth, client: element.clientWidth }));
      expect(edge.scroll, `the strip fits at ${width}px`).toBeLessThanOrEqual(edge.client + 1);
      // The Request's code stays whole beside it.
      const code = page.locator('[data-slot="page-strip"] li[aria-current="page"] > *').first();
      expect(
        await code.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
        `the code is whole at ${width}px`,
      ).toBe(true);
      await page.screenshot({ path: info.outputPath(`strip-reason-${width}.png`) });
    }
  } finally {
    if (user)
      try {
        await cleanupTestWorkspace(user.id);
      } finally {
        await deleteTestUser(user.id);
      }
  }
});

test("Pick up and Mark Done show the next state at once and roll back on a refusal", async ({ page }) => {
  test.setTimeout(240_000);
  let user: TestUser | undefined;
  try {
    user = await createTestUser("strip-instant");
    await page.setViewportSize({ width: 1440, height: 900 });
    const orgId = await provisionAndSignIn(page, user, { name: "Strip Instant", workspaceName: "Strip instant" });
    const id = await seedRequest(orgId, user.id, "Checkout keeps the saved card", 62);
    await page.goto(`/requests/${id}`);
    const pickUp = strip(page).getByRole("button", { name: "Pick up", exact: true });
    const markDone = strip(page).getByRole("button", { name: "Mark Done", exact: true });
    await expect(pickUp).toBeEnabled();

    // Pick up: Mark Done shows in the same moment, not pressable and not yet busy; busy only past the delay.
    let held = await holdNextAction(page, id, "pickUpRequest");
    const picked = await pressAndWatch(page, "Pick up");
    expect(picked.ms, "first change after Pick up").toBeLessThanOrEqual(100);
    expect(picked).toMatchObject({ next: "Mark Done", disabled: "true", busy: null });
    await held.seen;
    await expect(markDone).toHaveAttribute("aria-busy", "true");
    // The double-submit guard: pressing the new Mark Done sends nothing.
    const markDoneId = await moveActionId("markDone");
    let doneSent = 0;
    const watchDone = (request: import("@playwright/test").Request) => {
      if (request.method() === "POST" && request.headers()["next-action"] === markDoneId) doneSent++;
    };
    page.on("request", watchDone);
    await markDone.evaluate((button: HTMLButtonElement) => button.click());
    await page.waitForTimeout(300);
    page.off("request", watchDone);
    expect(held.count()).toBe(1);
    expect(doneSent, "Mark Done pressed before the pick up was confirmed").toBe(0);
    await held.release();
    await expect(toasts(page)).toContainText("Try again if this Request is still Open");
    await expect(pickUp).toBeEnabled();
    await expect(markDone).toHaveCount(0);

    // Confirmed, Mark Done becomes pressable.
    await pickUp.click();
    await expect(markDone).toBeEnabled({ timeout: 20_000 });
    await expect(markDone).not.toHaveAttribute("aria-disabled", "true");

    // Mark Done: the strip empties at once (Done has no next move here); a refusal brings Mark Done back.
    held = await holdNextAction(page, id, "markDone");
    const done = await pressAndWatch(page, "Mark Done");
    expect(done.ms, "first change after Mark Done").toBeLessThanOrEqual(100);
    expect(done.next).toBeNull();
    await held.seen;
    await held.release();
    await expect(toasts(page)).toContainText("Try again if this Request is still In progress");
    await expect(markDone).toBeEnabled();

    await markDone.click();
    await answerIsItLive(page, "not yet");
    await expect(markDone).toHaveCount(0);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-detail-panel] [data-detail-status]")).toHaveAttribute("data-status", "done");
  } finally {
    if (user)
      try {
        await cleanupTestWorkspace(user.id);
      } finally {
        await deleteTestUser(user.id);
      }
  }
});
