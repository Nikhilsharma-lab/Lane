import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Request, type Route } from "./helpers/test";

import { cleanupTestWorkspace, e2eDatabase, getTestWorkspaceId } from "./helpers/cleanup";
import {
  activitySection,
  answerIsItLive,
  expectStage,
  journeyPopup,
  pickEarliestReleaseDay,
  recordReleaseInPrompt,
  stepActions,
  streamRow,
} from "./helpers/journey";
import { isPartRead } from "./helpers/request-part-read";
import { toastRegion } from "./helpers/mark-done-undo";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";

// #278 (Build 6.2), #721: the Activity stream and the reader's step after it follow the bar with no reload (B1), show a
// close at once (C2-4), keep Create follow-up Request beside Measuring's Close Request and the rest under More with Void
// last (B36, #563), and offer Reopen on Done for 15 minutes from the saved Done time (B32). The meta line says when a
// result is overdue (C2-11, #719).

const DAY_MS = 86_400_000;

/** A conversion-rate goal: 62% now, 80% after release, measured for 7 days after release. */
const GOAL = {
  kind: "measurement",
  version: 4,
  primary: { key: "conversion", name: "", unit: "percent", current: 62, target: 80, noBaseline: false, check: "" },
  measurement: {
    audience: "all",
    audienceName: "",
    platform: "all",
    platformName: "",
    windowDays: 7,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [],
};

/** Inserts a Request by `userId` in their test workspace, with its saved moments. */
async function seedRequest(
  userId: string,
  title: string,
  more: { status?: "open" | "done"; createdAt?: string; pickedUpAt?: string; doneAt?: string } = {},
) {
  const orgId = await getTestWorkspaceId(userId);
  const sql = e2eDatabase();
  const id = randomUUID();
  try {
    await sql`
      INSERT INTO requests (id, org_id, title, description, status, created_by, assigned_to, expected_impact, prd_url, created_at, picked_up_at, done_at)
      VALUES (${id}, ${orgId}, ${title}, 'Returning customers give up when checkout asks for their card again.', ${more.status ?? "open"}, ${userId},
        ${more.status === "done" ? userId : null}, ${sql.json(GOAL)}, 'https://docs.example.test/prd', ${more.createdAt ?? new Date().toISOString()}, ${more.pickedUpAt ?? null}, ${more.doneAt ?? null})
    `;
    return id;
  } finally {
    await sql.end();
  }
}

/** The Request's saved code, LAN-n. */
async function requestCode(id: string) {
  const sql = e2eDatabase();
  try {
    const [row] = await sql<{ request_number: number }[]>`SELECT request_number FROM requests WHERE id = ${id}`;
    return `LAN-${row.request_number}`;
  } finally {
    await sql.end();
  }
}

/** This Request's journey reads: GET /api/requests/[id]/journey (decision 8.15). */
async function journeyReads(requestId: string, orgId: string) {
  return (request: Request) => isPartRead(request, "journey", requestId, orgId);
}

/** Holds every journey read until released: what Activity shows meanwhile comes from the live Request alone. */
async function holdJourneyReads(page: Page, matches: (request: Request) => boolean) {
  const gate = Promise.withResolvers<void>();
  const held: Promise<void>[] = [];
  const handler = (route: Route) => {
    if (!matches(route.request())) return route.fallback();
    const sent = gate.promise.then(() => route.continue());
    held.push(sent);
    return sent;
  };
  await page.route("**/requests/**", handler);
  return {
    held: () => held.length,
    async release() {
      // Every held read is sent on before the route goes, so none is left to the default handling.
      gate.resolve();
      await Promise.all(held);
      await page.unroute("**/requests/**", handler);
    },
  };
}

/** The workspace's rows go where they can: one with release history keeps them (history is immutable). Its
 * person's sessions and sign-in methods go either way. */
async function cleanup(userId: string) {
  try {
    await cleanupTestWorkspace(userId).catch((error) =>
      console.warn(`[e2e] kept the local rows of ${userId}'s workspace:`, (error as Error).message),
    );
  } finally {
    await deleteTestUser(userId);
  }
}

const strip = (page: Page) => page.locator('[data-slot="request-lifecycle-actions"]:visible');
const main = (page: Page) => page.getByRole("main");

test.describe("Activity stays current (#278, #721)", () => {
  test("B1, C2-4: the stream and the reader's step follow Pick up, Mark Done and Close without a result with no reload", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const user = await createTestUser("journey-current");
    try {
      const orgId = await provisionAndSignIn(page, user, { name: "Jo Journey", workspaceName: "Journey current" });
      const id = await seedRequest(user.id, "Saved cards survive a failed payment");
      const reads = await journeyReads(id, orgId);
      await page.goto(`/requests/${id}`);
      await expect(streamRow(page, "Jo Journey requested this")).toBeVisible({ timeout: 30_000 });
      await expect(activitySection(page).getByText("Loading activity…", { exact: true })).toHaveCount(0);
      // A mark on this document: a reload would start a new one without it.
      await page.evaluate(() => {
        (window as Window & { journeyNoReload?: boolean }).journeyNoReload = true;
      });

      // Pick up: the stage moves with the bar while the reads are still out; the step offers nothing until they agree.
      let hold = await holdJourneyReads(page, reads);
      await strip(page).getByRole("button", { name: "Pick up", exact: true }).click();
      await expectStage(main(page), "In progress");
      await expect(stepActions(page).getByRole("button", { name: "Close without a result", exact: true })).toHaveCount(
        0,
      );
      await expect(strip(page).getByRole("button", { name: "Mark Done", exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect.poll(() => hold.held()).toBeGreaterThan(0);
      await hold.release();
      // Mark Done's hold goes on at once. Pick up asked for one read, now on its way, so the hold catches nothing of
      // Pick up's: a second read, sent once the server row caught up, would be caught. While the Journey was read
      // through a Server Action, that held read kept Mark Done from being sent until the hold ended (#656's and #678's
      // CI failures); it is a GET read route now (decision 8.15), and a move still reads it once.
      hold = await holdJourneyReads(page, reads);
      await expect(stepActions(page).getByRole("button", { name: "Close without a result", exact: true })).toBeVisible({
        timeout: 20_000,
      });
      // Decision 5: the pickup row names the current assignee. Decision 4: Mark Done is among the step's actions too.
      await expect(streamRow(page, "picked it up")).toContainText("Jo Journey picked it up");
      await expect(stepActions(page).getByRole("button", { name: "Mark Done", exact: true })).toBeVisible();

      // Mark Done: the stage at once; Record release once the reads agree.
      await strip(page).getByRole("button", { name: "Mark Done", exact: true }).click();
      // The prompt is modal, and it can open before Done is first read: the page behind it is inert, out of reach of
      // getByRole. Once it closes, its reads still held, the stage shows what the live Request alone says.
      await answerIsItLive(page, "not yet");
      await expectStage(main(page), "Done");
      await hold.release();
      await expect(stepActions(page).getByRole("button", { name: "Record release", exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(streamRow(page, "marked it Done")).toContainText("Jo Journey marked it Done");

      // Close without a result: Closed at once, with a message, before the reads bring who closed it.
      await stepActions(page).getByRole("button", { name: "Close without a result", exact: true }).click();
      // #277: the form opens in its Journey popup.
      const closing = journeyPopup(page, "Close without a result");
      await closing.getByRole("combobox", { name: "Why" }).click();
      await page.getByRole("option", { name: "Rolled back" }).click();
      hold = await holdJourneyReads(page, reads);
      await closing.getByRole("button", { name: "Close without a result", exact: true }).click();
      await expectStage(main(page), "Closed");
      await expect(stepActions(page).getByRole("button")).toHaveCount(0);
      await expect(toastRegion(page)).toContainText("Request closed");
      await hold.release();
      await expect(streamRow(page, "closed it without a result")).toContainText(
        "Jo Journey closed it without a result",
        { timeout: 20_000 },
      );
      expect(await page.evaluate(() => (window as Window & { journeyNoReload?: boolean }).journeyNoReload)).toBe(true);
    } finally {
      await cleanup(user.id);
    }
  });

  test("B36, C2-11, #563: an overdue Measuring step keeps Create follow-up Request beside Close Request and a More menu with Void last, the meta line says the result was due, and the new follow-up opens", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const user = await createTestUser("journey-more");
    try {
      const orgId = await provisionAndSignIn(page, user, { name: "Mo More", workspaceName: "Journey more" });
      // Filed, picked up and Done 60 days ago, so a release on the day it was filed is long past its 7-day result.
      const filed = new Date(Date.now() - 60 * DAY_MS);
      const id = await seedRequest(user.id, "Checkout keeps the saved card", {
        status: "done",
        createdAt: filed.toISOString(),
        pickedUpAt: filed.toISOString(),
        doneAt: filed.toISOString(),
      });
      void orgId;
      await page.goto(`/requests/${id}`);
      const step = stepActions(page);
      // Reopen's 15 minutes ended long ago.
      await expect(step.getByRole("button", { name: "Record release", exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(step.getByRole("button", { name: "Reopen", exact: true })).toHaveCount(0);
      await step.getByRole("button", { name: "Record release", exact: true }).click();
      // #277: the form opens in its Journey popup; its date picker starts at the pickup day, the day it was filed.
      const releasing = journeyPopup(page, "Record release");
      await pickEarliestReleaseDay(page, releasing);
      await releasing.getByLabel("Value before release (%)", { exact: true }).fill("62");
      await releasing
        .getByLabel("Release evidence", { exact: true })
        .fill("Feature flag at 100% since the day it was filed");
      await releasing.getByRole("checkbox", { name: "The agreed audience received this work" }).check();
      await releasing.getByRole("button", { name: "Mark as released", exact: true }).click();

      // C2-11: the meta line says how overdue the result is, in the warning ink at text contrast.
      await expectStage(main(page), "Measuring");
      const overdue = main(page).locator('[data-detail-meta="stage"] [data-tone="warning"]');
      await expect(overdue).toHaveText(/^overdue \d+ days$/, { timeout: 20_000 });
      const [tone, ink] = await overdue.evaluate((element) => {
        const probe = document.createElement("span");
        probe.style.color = "var(--request-warning-ink)";
        element.after(probe);
        const colours = [getComputedStyle(element).color, getComputedStyle(probe).color];
        probe.remove();
        return colours;
      });
      expect(tone).toBe(ink);
      await expect(streamRow(page, "Release recorded")).toContainText(
        "Evidence: Feature flag at 100% since the day it was filed",
      );

      // Close Request, then Create follow-up Request (#563), and More; each plain, none greyed (#721).
      await expect(step.getByRole("button")).toHaveText(["Close Request", "Create follow-up Request", "More"], {
        timeout: 20_000,
      });
      await expect(step.getByRole("button", { name: "Close Request", exact: true })).toBeEnabled();
      await step.getByRole("button", { name: "More", exact: true }).click();
      const menu = page.getByRole("menu", { name: "More", exact: true });
      await expect(menu.getByRole("menuitem")).toHaveText([
        "Close without a result",
        "Correct release",
        "Void incorrect release",
      ]);
      // Void is last, set apart by the menu's one separator.
      expect(
        await menu.evaluate((element) =>
          [...element.querySelectorAll('[role="separator"], [role="menuitem"]')].map((item) =>
            item.getAttribute("role") === "separator" ? "—" : item.textContent,
          ),
        ),
      ).toEqual(["Close without a result", "Correct release", "—", "Void incorrect release"]);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(step.getByRole("button", { name: "More", exact: true })).toBeFocused();
      await page.screenshot({ path: test.info().outputPath("B36-measuring-overdue-1440-light.png"), fullPage: true });

      // #563: the follow-up popup names the original under its heading; Cancel hands focus back to the button.
      const followUp = step.getByRole("button", { name: "Create follow-up Request", exact: true });
      const original = `Follow-up of ${await requestCode(id)} · Checkout keeps the saved card`;
      await followUp.click();
      const following = journeyPopup(page, "Create follow-up Request");
      await expect(following.getByText(original, { exact: true })).toBeVisible();
      await expect(following).toHaveAccessibleDescription(original);
      await following.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(following).toHaveCount(0);
      await expect(followUp).toBeFocused();

      // The list's preview pane offers the same step.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await page.locator(`[data-request-grid] [role="row"][data-request-id="${id}"] [data-request-code]`).click();
      const preview = page.getByRole("region", { name: "Request preview" });
      await expect(preview).toBeVisible();
      await expect(stepActions(preview).getByRole("button")).toHaveText(
        ["Close Request", "Create follow-up Request", "More"],
        { timeout: 30_000 },
      );

      // Created from the Request page, Lane opens the new Request; its stream's first row carries the reason.
      await page.goto(`/requests/${id}`);
      await followUp.click();
      await following.getByLabel("What changed and why").fill("Returning shoppers on mobile still re-enter the card");
      await following.getByRole("button", { name: "Create follow-up Request", exact: true }).click();
      await page.waitForURL((url) => url.pathname.startsWith("/requests/") && !url.pathname.endsWith(id));
      await expect(main(page).locator('[data-detail-meta="follow-up"]')).toHaveText(
        `Follow-up of ${await requestCode(id)} Checkout keeps the saved card`,
        { timeout: 30_000 },
      );
      await expect(streamRow(page, "requested this")).toContainText(
        "Returning shoppers on mobile still re-enter the card",
      );
    } finally {
      await cleanup(user.id);
    }
  });

  test("B32: Reopen shows on Done, returns to In progress with Back to In progress, ends with its 15 minutes and is gone after a release", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const user = await createTestUser("journey-reopen");
    try {
      await provisionAndSignIn(page, user, { name: "Rae Reopen", workspaceName: "Journey reopen" });
      const now = Date.now();
      const id = await seedRequest(user.id, "Saved card shows its last four digits", {
        status: "done",
        pickedUpAt: new Date(now - 60_000).toISOString(),
        doneAt: new Date(now).toISOString(),
      });
      await page.goto(`/requests/${id}`);
      const step = stepActions(page);
      const reopen = step.getByRole("button", { name: "Reopen", exact: true });
      await expect(reopen).toBeVisible({ timeout: 30_000 });
      await expect(step.getByRole("button")).toHaveText(["Record release", "Reopen", "Close without a result"]);
      await page.screenshot({ path: test.info().outputPath("B32-done-reopen-1440-light.png"), fullPage: true });

      // Reopen: back to In progress, said in the toast's words, with no reload.
      await reopen.click();
      await expectStage(main(page), "In progress");
      await expect(toastRegion(page)).toContainText("Back to In progress", { timeout: 20_000 });
      await expect(strip(page).getByRole("button", { name: "Mark Done", exact: true })).toBeVisible();
      await page.reload();
      await expectStage(main(page), "In progress", 30_000);
      // Reopen cleared the Done time, so the stream has no Done row (decision 5).
      await expect(streamRow(page, "picked it up")).toBeVisible();
      await expect(streamRow(page, "marked it Done")).toHaveCount(0);

      // Marked Done again: Reopen is back, and using it takes the toast's Undo with it.
      await strip(page).getByRole("button", { name: "Mark Done", exact: true }).click();
      await answerIsItLive(page, "not yet");
      await expect(toastRegion(page).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
      await expect(reopen).toBeVisible({ timeout: 20_000 });
      await reopen.click();
      await expect(toastRegion(page)).toContainText("Back to In progress", { timeout: 20_000 });
      await expect(toastRegion(page).getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
      await expectStage(main(page), "In progress");

      // Recording the release ends it: Measuring has no Reopen.
      await expect(strip(page).getByRole("button", { name: "Mark Done", exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await strip(page).getByRole("button", { name: "Mark Done", exact: true }).click();
      await answerIsItLive(page, "yes");
      await recordReleaseInPrompt(page, "Feature flag at 100% for every shopper");
      await expectStage(main(page), "Measuring");
      await expect(activitySection(page).getByRole("button", { name: "Reopen", exact: true })).toHaveCount(0);
      await page.reload();
      await expectStage(main(page), "Measuring", 30_000);
      await expect(activitySection(page).getByRole("button", { name: "Reopen", exact: true })).toHaveCount(0);

      // The window ends on the page's clock, from the saved Done time: the button goes without a reload.
      const late = await seedRequest(user.id, "Saved card survives a reload", {
        status: "done",
        pickedUpAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        doneAt: new Date(Date.now() - 14 * 60_000).toISOString(),
      });
      await page.clock.install({ time: Date.now() });
      await page.goto(`/requests/${late}`);
      const lateReopen = stepActions(page).getByRole("button", { name: "Reopen", exact: true });
      await expect(lateReopen).toBeVisible({ timeout: 30_000 });
      await page.clock.fastForward(70_000);
      await expect(lateReopen).toHaveCount(0);
      await expect(stepActions(page).getByRole("button", { name: "Record release", exact: true })).toBeVisible();
    } finally {
      await cleanup(user.id);
    }
  });
});
