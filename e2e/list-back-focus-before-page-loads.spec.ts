import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, e2eDatabase } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { streamedIn } from "./helpers/streamed";

/**
 * Found on Lane Staging, 2026-12-17: open a row of the Requests list and press the browser's Back before the Request
 * page has loaded, and focus fell to the page body. Only the loaded page remembered which row it came from. The list
 * now remembers the row it opened, at the moment it opens it, so Back focuses that row however soon it comes, with
 * the list where it was. A reload, or a fresh visit to the list, moves focus nowhere.
 *
 * Run it with the database slowed (docs/agents/local-browser-checks.md §7), so the page is still loading when Back is
 * pressed: LANE_E2E_DB_DELAY_MS=1500. Without the delay the page can land before Back, and the early checks skip.
 */

const ROW = '[data-request-grid] [role="row"][data-request-id]';
const row = (page: Page, id: string) => page.locator(`${ROW}[data-request-id="${id}"]`).filter({ visible: true });
const grid = (page: Page) => page.locator("[data-request-grid]").filter({ visible: true });
const heading = (page: Page) => page.locator("#request-title");
const focused = (page: Page) =>
  page.evaluate(
    () => document.activeElement?.getAttribute("data-request-id") ?? document.activeElement?.tagName ?? null,
  );
type Opened = { id: string; top: number };
/** A whole page load behind the slowed database outlasts the default 30s; `listReady` waits for what matters. */
const LOAD = { waitUntil: "commit", timeout: 120_000 } as const;

/** The list's own scroller: the grid's nearest ancestor that scrolls. With `to`, scrolls it there first. */
const listScrollTop = (page: Page, to?: number) =>
  grid(page).evaluate((element, top) => {
    let scroller = element.parentElement;
    while (scroller && getComputedStyle(scroller).overflowY !== "auto") scroller = scroller.parentElement;
    if (!scroller) throw new Error("The list has no scroller");
    if (top !== undefined) scroller.scrollTop = top;
    return scroller.scrollTop;
  }, to);

async function seed(orgId: string, userId: string) {
  const sql = e2eDatabase();
  const rows = Array.from({ length: 25 }, (_, index) => ({
    id: randomUUID(),
    org_id: orgId,
    title: `Returning row ${String(index + 1).padStart(2, "0")}`,
    description: "Seeded by list-back-focus-before-page-loads.spec.ts",
    status: "open",
    created_by: userId,
    created_at: new Date(Date.now() - (index + 1) * 60_000),
  }));
  try {
    await sql`INSERT INTO requests ${sql(rows)}`;
  } finally {
    await sql.end();
  }
  // Newest first: the list shows them in this order.
  return rows.map((seeded) => seeded.id);
}

async function withList(page: Page, label: string, run: (ids: string[]) => Promise<void>) {
  const owner = await createTestUser(label);
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    const orgId = await provisionAndSignIn(page, owner, { name: "Row Opener", workspaceName: `Back focus ${label}` });
    await run(await seed(orgId, owner.id));
  } finally {
    await cleanupTestWorkspace(owner.id);
    await deleteTestUser(owner.id);
  }
}

async function listReady(page: Page) {
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 120_000 });
  await streamedIn(page);
  await expect(page.locator(ROW).filter({ visible: true }).first()).toBeVisible({ timeout: 120_000 });
  // What the page loads on its own (the preview's code, the row menus' behaviour) has arrived before the test acts.
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
}

/**
 * Scrolls the list part way down and focuses the first row then wholly in view, so focusing it scrolls nothing.
 * Returns the row's Request and how far the list is scrolled.
 */
async function focusRowPartWayDown(page: Page): Promise<Opened> {
  const room = await grid(page).evaluate((element) => {
    let scroller = element.parentElement;
    while (scroller && getComputedStyle(scroller).overflowY !== "auto") scroller = scroller.parentElement;
    if (!scroller) throw new Error("The list has no scroller");
    return scroller.scrollHeight - scroller.clientHeight;
  });
  const top = Math.floor(Math.min(300, room / 2));
  expect(top, "the list is too short to scroll").toBeGreaterThan(50);
  await expect.poll(() => listScrollTop(page, top)).toBe(top);
  const id = await grid(page).evaluate((element) => {
    let scroller = element.parentElement;
    while (scroller && getComputedStyle(scroller).overflowY !== "auto") scroller = scroller.parentElement;
    const box = scroller!.getBoundingClientRect();
    const inView = [...element.querySelectorAll<HTMLElement>('[role="row"][data-request-id]')].find((candidate) => {
      const at = candidate.getBoundingClientRect();
      return at.height > 0 && at.top >= box.top + 60 && at.bottom <= box.bottom - 60;
    });
    if (!inView) throw new Error("No row is in view");
    return inView.dataset.requestId!;
  });
  await row(page, id).focus();
  await expect(row(page, id)).toBeFocused();
  expect(await listScrollTop(page), "focusing the row scrolled the list").toBe(top);
  return { id, top };
}

/** Waits for the Request page's address, then goes Back at once. True when its heading hadn't appeared yet. */
async function backBeforeThePageLoads(page: Page, { id }: Opened) {
  await expect(page).toHaveURL(new RegExp(`/requests/${id}$`), { timeout: 60_000 });
  const early = (await heading(page).count()) === 0;
  await page.goBack();
  return early;
}

async function backAfterThePageLoads(page: Page, { id }: Opened) {
  await expect(page).toHaveURL(new RegExp(`/requests/${id}$`), { timeout: 60_000 });
  await expect(heading(page)).toBeVisible({ timeout: 60_000 });
  await streamedIn(page);
  await page.goBack();
}

async function focusedWhereTheListWas(page: Page, { id, top }: Opened) {
  await expect(page).toHaveURL(/\/$/);
  await expect(row(page, id)).toBeFocused({ timeout: 30_000 });
  expect(await listScrollTop(page), "the list is no longer where it was").toBe(top);
}

test.describe.configure({ timeout: 480_000 });

test("Enter, then Back before the Request page loads, focuses the row it opened; a reload or a fresh visit doesn't", async ({
  page,
}) => {
  await withList(page, "back-focus-enter-early", async () => {
    await page.goto("/", LOAD);
    await listReady(page);
    const opened = await focusRowPartWayDown(page);
    await page.keyboard.press("Enter");
    const early = await backBeforeThePageLoads(page, opened);
    test.skip(!early, "The Request page loaded before Back: run with LANE_E2E_DB_DELAY_MS=1500.");
    await focusedWhereTheListWas(page, opened);

    // A reload of the list moves focus nowhere.
    await page.reload(LOAD);
    await listReady(page);
    expect(await focused(page)).toBe("BODY");

    // Nor does a fresh visit to the list after opening a row.
    const again = await focusRowPartWayDown(page);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/requests/${again.id}$`), { timeout: 60_000 });
    await page.goto("/", LOAD);
    await listReady(page);
    expect(await focused(page)).toBe("BODY");
  });
});

test("Enter, then Back after the Request page loads, focuses the row it opened", async ({ page }) => {
  await withList(page, "back-focus-enter-loaded", async () => {
    await page.goto("/", LOAD);
    await listReady(page);
    const opened = await focusRowPartWayDown(page);
    await page.keyboard.press("Enter");
    await backAfterThePageLoads(page, opened);
    await focusedWhereTheListWas(page, opened);
  });
});

test("a click on the title, then Back before or after the Request page loads, focuses the row it opened", async ({
  page,
}) => {
  await withList(page, "back-focus-click", async (ids) => {
    await page.goto("/", LOAD);
    await listReady(page);
    // #636: beside the preview a click only previews. Folded (Space), a click on the title opens the page.
    await row(page, ids[0]).focus();
    await page.keyboard.press("Space");
    await expect(page.locator("[data-request-peek]")).toHaveCount(0);

    const opened = await focusRowPartWayDown(page);
    await row(page, opened.id).locator("a[data-request-title]").click();
    const early = await backBeforeThePageLoads(page, opened);
    await focusedWhereTheListWas(page, opened);

    await row(page, opened.id).locator("a[data-request-title]").click();
    await backAfterThePageLoads(page, opened);
    await focusedWhereTheListWas(page, opened);
    test.skip(!early, "The Request page loaded before the first Back: run with LANE_E2E_DB_DELAY_MS=1500.");
  });
});
