import { expect, test, type Page, type Route } from "./helpers/test";

import { cleanupTestWorkspace, seedPreviewFixtures, seedTestRequest } from "./helpers/cleanup";
import { provisionAndSignIn } from "./helpers/auth";
import { skipUnlessProductionBuild } from "./helpers/production-build";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { settled } from "./helpers/settled";
import { streamedIn } from "./helpers/streamed";

// #271 (Build 4 of #256, walk findings A115 and A116): opening a Request from Impact shows the Request's own
// skeleton, never the Requests list's, and the Request preview draws its skeleton with Close from its first frame,
// even while its code is still on the way.

type FirstSight = Window & { firstSight: Record<string, string> };

/** Notes, for each selector, the markup of the first element drawn that matches it. */
async function watchFirstSight(page: Page, selectors: Record<string, string>) {
  await page.evaluate((selectors) => {
    const seen: Record<string, string> = {};
    (window as unknown as FirstSight).firstSight = seen;
    const check = () => {
      for (const [name, selector] of Object.entries(selectors)) {
        const element = document.querySelector(selector);
        if (element && !(name in seen)) seen[name] = element.outerHTML;
      }
    };
    check();
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true });
  }, selectors);
}
const firstSight = (page: Page) => page.evaluate(() => ({ ...(window as unknown as FirstSight).firstSight }));

/** Holds matching requests until `release` is called. */
function holdUntilReleased() {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handler = async (route: Route) => {
    await released;
    await route.continue().catch(() => undefined);
  };
  return { handler, release };
}

/** The page has loaded, and Lane's links have read their pages ahead (after load and the first idle moment). */
async function settle(page: Page) {
  await page.waitForLoadState("load");
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
}

test("opening a Request from Impact never draws the Requests list's skeleton on the way (A115)", async ({ page }) => {
  test.setTimeout(300_000);
  const user = await createTestUser("frame-loading-impact");
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await provisionAndSignIn(page, user, { name: "Loading PM", workspaceName: "Lane E2E Loading", role: "pm" });
    const request = await seedTestRequest(user.id, "Loading from Impact");

    // A115 happens when the click comes before Lane's links have read the Request ahead (a slow connection, or a
    // click soon after the page arrives). Reads ahead of Request pages never answer here, so the click's own
    // page request does the work, and it waits a moment so whatever loading frame the move draws stays on screen.
    await page.route("**/requests/**", (route, request) =>
      request.headers()["next-router-prefetch"] ? undefined : route.fallback(),
    );
    await page.goto("/impact", { waitUntil: "domcontentloaded" });
    const row = page
      .getByRole("tabpanel", { name: "My work", exact: true })
      .locator(`a[data-request-id="${request.id}"]`);
    await expect(row).toBeVisible();
    await settle(page);

    const hold = holdUntilReleased();
    await page.route(`**/requests/${request.id}**`, (route, req) =>
      req.headers()["rsc"] === "1" && !req.headers()["next-router-prefetch"] ? hold.handler(route) : route.fallback(),
    );
    await watchFirstSight(page, { detail: '[data-skeleton="detail"]', list: '[data-skeleton="list"]' });
    await row.click();
    await page.waitForTimeout(1_500);
    hold.release();
    await expect(page.locator("#request-title")).toHaveText("Loading from Impact");
    // The list's skeleton never shows on the way to a Request.
    expect(Object.keys(await firstSight(page))).not.toContain("list");
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

test("the Request preview draws its skeleton with Close from its first frame while its code loads (A116)", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const user = await createTestUser("frame-loading-preview");
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await provisionAndSignIn(page, user, {
      name: "Preview Loading PM",
      workspaceName: "Lane E2E Preview loading",
      role: "pm",
    });
    const [id] = await seedPreviewFixtures(user.id, ["Preview while its code loads"]);

    // #636: the list's preview shows from arrival unless folded; it starts folded here, so its code hasn't loaded.
    await page.addInitScript(() => window.localStorage.setItem("lane:request-preview", "folded"));
    await page.mouse.move(5, 5);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await streamedIn(page);
    const title = page.locator(`[data-request-grid] [role="row"][data-request-id="${id}"] a[data-request-title]`);
    await expect(title).toBeVisible();
    await settle(page);
    await page.evaluate(() => window.localStorage.removeItem("lane:request-preview"));

    // From here on, scripts the page asks for (the preview's code among them) wait.
    const hold = holdUntilReleased();
    await page.route("**/_next/static/chunks/**", hold.handler);
    const preview = page.getByRole("region", { name: "Request preview" });
    await watchFirstSight(page, { panel: "[data-request-peek]" });
    await page.getByRole("button", { name: "Show preview", exact: true }).click();
    await expect(preview).toBeVisible();

    // A116: the first frame of the panel is the skeleton with its bar's start (#636: the list's stepper), never a bare
    // control.
    const stepper = '[data-skeleton="request-preview"] [role="group"][aria-label="Request 1 of 1 in the list"]';
    const first = await page.evaluate(
      ({ html, stepper }) => {
        const panel = new DOMParser().parseFromString(html, "text/html").querySelector("[data-request-peek]")!;
        return {
          skeleton: !!panel.querySelector('[data-skeleton="request-preview"]'),
          stepper: !!panel.querySelector(stepper),
          blocks:
            panel.querySelectorAll(
              '[data-skeleton="request-preview"] [aria-busy], [data-skeleton="request-preview"] header',
            ).length > 0,
        };
      },
      { html: (await firstSight(page)).panel, stepper },
    );
    expect(first).toEqual({ skeleton: true, stepper: true, blocks: true });
    await expect(preview.locator(stepper)).toBeVisible();
    // #701 (P3): at 1440 the loaded preview docks the side panel, so the skeleton keeps its place and the reading
    // column doesn't jump narrower when the Request lands.
    await settled(preview);
    const loading = await preview
      .getByRole("status", { name: "Loading Request preview" })
      .evaluate(
        (title) =>
          title.closest("header")!.parentElement!.getBoundingClientRect().toJSON() as { x: number; width: number },
      );

    hold.release();
    await page.unroute("**/_next/static/chunks/**");
    await expect(
      preview.getByRole("heading", { level: 2, name: "Preview while its code loads", exact: true }),
    ).toBeVisible();
    await expect(preview.getByRole("complementary", { name: "Details", exact: true })).toBeVisible();
    const loaded = (await preview.locator("[data-detail-body]").boundingBox())!;
    expect(Math.abs(loaded.x - loading.x), "the reading column's start moved").toBeLessThanOrEqual(1);
    expect(Math.abs(loaded.width - loading.width), "the reading column's width changed").toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "Hide preview", exact: true }).click();
    await expect(preview).toHaveCount(0);
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

test("on a phone, a Request opened from Inbox shows its skeleton at once on a slow connection (A115)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const user = await createTestUser("frame-loading-inbox-phone");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    await provisionAndSignIn(page, user, {
      name: "Inbox Loading PM",
      workspaceName: "Lane E2E Inbox loading",
      role: "pm",
    });
    const [id] = await seedPreviewFixtures(user.id, ["Opened from the phone Inbox"]);
    await page.goto("/inbox", { waitUntil: "domcontentloaded" });
    const open = page
      .locator(`[data-inbox-item] button[data-inbox-open]`)
      .filter({ hasText: "Opened from the phone Inbox" });
    await expect(open).toBeVisible({ timeout: 60_000 });
    await settle(page);

    // From here the connection is a slow phone's (400 ms each way), and the tap's own page request never answers in
    // time: whatever the tap draws within a second comes from what the Inbox read ahead after it loaded.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 400,
      downloadThroughput: 50_000,
      uploadThroughput: 50_000,
    });
    const hold = holdUntilReleased();
    await page.route(`**/requests/${id}**`, (route, req) =>
      req.headers()["rsc"] === "1" && !req.headers()["next-router-prefetch"] ? hold.handler(route) : route.fallback(),
    );
    await open.tap();
    await expect(page.locator('[data-skeleton="detail"]')).toBeVisible({ timeout: 1_000 });
    await page.screenshot({ path: test.info().outputPath("A115-inbox-phone-skeleton.png") });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    hold.release();
    await expect(page.locator("#request-title")).toHaveText("Opened from the phone Inbox", { timeout: 30_000 });
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await context.close();
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

// Fix round 5: the test above passes because the Inbox reads its Requests ahead once it has loaded and is idle. On a
// slow connection that read hasn't finished when the tap comes, and the tap still has to show the Request skeleton.
test("on a phone, a Request opened from Inbox shows its skeleton at once even before the Inbox has read it ahead (A115)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const user = await createTestUser("frame-loading-inbox-phone-cold");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    await provisionAndSignIn(page, user, { name: "Inbox Cold PM", workspaceName: "Lane E2E Inbox cold", role: "pm" });
    const [id] = await seedPreviewFixtures(user.id, ["Opened before the read-ahead"]);
    // Every read of the Request's page, the read-ahead and the tap's own, waits: nothing about it has arrived.
    const hold = holdUntilReleased();
    let readAhead = 0;
    await page.route(`**/requests/${id}**`, (route, req) => {
      if (req.headers()["rsc"] !== "1") return route.fallback();
      if (req.headers()["next-router-prefetch"]) readAhead += 1;
      return hold.handler(route);
    });
    await page.goto("/inbox", { waitUntil: "domcontentloaded" });
    const open = page
      .locator(`[data-inbox-item] button[data-inbox-open]`)
      .filter({ hasText: "Opened before the read-ahead" });
    await expect(open).toBeVisible({ timeout: 60_000 });
    await settle(page);
    await open.tap();
    await expect(page.locator('[data-skeleton="detail"]')).toBeVisible({ timeout: 1_000 });
    await expect(page.locator("[data-inbox-item]")).toHaveCount(0);
    // 0.7 s after the tap it is drawn, not still waiting out the placeholder's short delay and fade.
    await page.waitForTimeout(700);
    expect(
      await page
        .locator('[data-skeleton="detail"]')
        .evaluate((node) => getComputedStyle(node.closest("[data-placeholder]")!).opacity),
    ).toBe("1");
    await page.screenshot({ path: test.info().outputPath("A115-inbox-phone-cold-skeleton.png") });
    test.info().annotations.push({ type: "read-ahead requests held", description: String(readAhead) });
    hold.release();
    await expect(page.locator("#request-title")).toHaveText("Opened before the read-ahead", { timeout: 30_000 });
    await expect(page.locator('[data-skeleton="detail"]')).toHaveCount(0);

    // Back to the Inbox: it is the Inbox again, not a skeleton left behind.
    await page.goBack();
    await expect(open).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-skeleton="detail"]')).toHaveCount(0);
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await context.close();
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

// React shows a streamed part of the page by moving it out of a hidden holder on the next frame, and a background tab
// draws no frames. When something in the frame changes meanwhile (the composer's code arriving, say), React draws the
// Request itself and the streamed copy waits, hidden, for a frame. Only one of the two may be the Request's title.
test("a Request page loaded in a tab that isn't drawing has one #request-title", async ({ page }) => {
  test.setTimeout(300_000);
  const user = await createTestUser("frame-loading-one-title");
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await provisionAndSignIn(page, user, { name: "One Title PM", workspaceName: "Lane E2E One title", role: "pm" });
    const request = await seedTestRequest(user.id, "One title at a time");
    await page.addInitScript(() => {
      // Like a tab behind other windows: no frames for the first 3 s.
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        performance.now() < 3_000
          ? window.setTimeout(() => frame(callback), 3_000 - performance.now())
          : frame(callback);
      const seen = { most: 0 };
      (window as unknown as { titles: typeof seen }).titles = seen;
      new MutationObserver(() => {
        seen.most = Math.max(seen.most, document.querySelectorAll('[id="request-title"]').length);
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["id"] });
    });
    for (let load = 0; load < 3; load++) {
      await page.goto(`/requests/${request.id}`);
      await expect(page.getByRole("heading", { level: 1, name: "One title at a time", exact: true })).toBeVisible();
      await page.waitForTimeout(3_500);
      await expect(page.locator("#request-title")).toHaveText("One title at a time");
      expect(await page.evaluate(() => (window as unknown as { titles: { most: number } }).titles.most)).toBe(1);
    }
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

test("B27: while a Request loads, its skeleton holds the comments part, shaped like the Activity stream and the comment box, on the shared placeholder timing", async ({
  browser,
}) => {
  // Only the tap's own page read is held; the address moves at once because the read ahead brought the page's shape.
  skipUnlessProductionBuild("`next dev` reads no page ahead, so the address waits for the held page");
  test.setTimeout(300_000);
  const user = await createTestUser("frame-loading-comments");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    await provisionAndSignIn(page, user, {
      name: "Inbox Loading PM",
      workspaceName: "Lane E2E Loading comments",
      role: "pm",
    });
    const [id] = await seedPreviewFixtures(user.id, ["Comments placeholder"]);
    await page.goto("/inbox", { waitUntil: "domcontentloaded" });
    const open = page.locator(`[data-inbox-item] button[data-inbox-open]`).filter({ hasText: "Comments placeholder" });
    await expect(open).toBeVisible({ timeout: 60_000 });
    await settle(page);

    // The tap's own page read waits, so the Request's skeleton stays on screen.
    const hold = holdUntilReleased();
    await page.route(`**/requests/${id}**`, (route, req) =>
      req.headers()["rsc"] === "1" && !req.headers()["next-router-prefetch"] ? hold.handler(route) : route.fallback(),
    );
    await open.tap();
    const part = page.locator('[data-skeleton="detail"] [data-skeleton-part="activity"]');
    await expect(part).toBeVisible({ timeout: 5_000 });
    // Its heading and the stream (rows and a comment with its avatar), then the comment box at the foot (#721), hidden
    // from screen readers like the rest of the skeleton, inside the shared placeholder that waits and fades (Build 2).
    await expect(part.locator('[data-skeleton-part="activity-row"]')).toHaveCount(2);
    await expect(part.locator('[data-skeleton-part="comment"]')).toHaveCount(1);
    const composer = page.locator('[data-skeleton="detail"] [data-skeleton-part="composer"]');
    await expect(composer).toHaveCount(1);
    for (const shown of [part, composer])
      expect(
        await shown.evaluate((node) => Boolean(node.closest("[data-placeholder]")) && node.getAttribute("aria-hidden")),
      ).toBe("true");
    const column = (node: Element) => {
      const rect = node.getBoundingClientRect();
      return { left: Math.round(rect.left), width: Math.round(rect.width) };
    };
    // Measured once the address has moved: the skeleton is drawn again as it does, and the one before it measures 0.
    await page.waitForURL(`**/requests/${id}`);
    const box = await part.evaluate(column);
    hold.release();
    await expect(page.locator("#request-title")).toHaveText("Comments placeholder", { timeout: 30_000 });
    // The loaded section sits in the same column.
    expect(await page.getByRole("main").locator("#activity").evaluate(column)).toEqual(box);
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await context.close();
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
