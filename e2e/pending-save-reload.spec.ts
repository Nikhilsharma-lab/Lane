import type { Dialog, Page } from "@playwright/test";
import { createRoleWorkspace, hydrated, seedRoleRequest, type Person } from "./helpers/role-workspace";
import { withE2EDatabase } from "./helpers/database";
import { expect, test } from "./helpers/test";
import { button, openRequest } from "./workspace-roles-fixtures";

// A change shows at once and saves in the background (useOptimisticAction). On Lane Staging a save took 1.3–2.6 s, and
// a reload in that time either cut the save off or read the page before it landed, so the old state came back.
// While any change is still saving, leaving the page asks first (the browser's beforeunload prompt), and staying lets
// the save land. Run it with LANE_E2E_DB_DELAY_MS (docs/agents/local-browser-checks.md §7), so the save is still in
// flight when the reload starts.
//
// Next sends Server Actions one at a time. The Request page's own reads (the Journey, Iterations of this problem and
// Reviewers) go through GET read routes, never Server Actions (decision 8.15), so a save pressed as the page opens
// leaves at once instead of waiting behind them. Then even pressing Reload in the prompt keeps it once it has landed.

const panelPriority = (page: Page) =>
  page.getByRole("complementary", { name: "Details" }).getByRole("combobox", { name: /^Priority: / });

const subscriptionOf = (requestId: string, person: Person) =>
  withE2EDatabase(async (sql) => {
    const [row] = await sql<{ state: string }[]>`
      select state from request_subscriptions where request_id = ${requestId} and user_id = ${person.id}`;
    return row?.state ?? null;
  });

const priorityOf = (requestId: string) =>
  withE2EDatabase(async (sql) => {
    const [row] = await sql<{ priority: string }[]>`select priority from requests where id = ${requestId}`;
    return row.priority;
  });

/** Records each prompt the browser shows, and answers it as a person choosing to stay on the page. */
function stayWhenAsked(page: Page) {
  const prompts: string[] = [];
  page.on("dialog", (dialog: Dialog) => {
    prompts.push(dialog.type());
    void dialog.dismiss();
  });
  return prompts;
}

/** The answer to the save whose arguments start with `args`: the page calls other actions too. */
function answered(page: Page, args: string) {
  const answer = page.waitForResponse(
    (response) => response.request().method() === "POST" && (response.request().postData() ?? "").startsWith(args),
    { timeout: 120_000 },
  );
  // A test that fails before it waits for the answer reports its own failure, not this wait's page closing.
  answer.catch(() => {});
  return answer;
}

/** When the save whose arguments start with `args` leaves the browser, as Date.now(). */
function sentAt(page: Page, args: string) {
  const sent = page
    .waitForRequest((request) => request.method() === "POST" && (request.postData() ?? "").startsWith(args), {
      timeout: 120_000,
    })
    .then(() => Date.now());
  sent.catch(() => {});
  return sent;
}

/** When `saved()` first says the save reached the database, as Date.now(). */
function savedAt(saved: () => Promise<boolean>) {
  const at = expect
    .poll(saved, { timeout: 120_000, intervals: [100] })
    .toBe(true)
    .then(() => Date.now());
  at.catch(() => {});
  return at;
}

/**
 * Reloads, and answers the browser's prompt as a person who waits a moment for the save to land, then presses Reload
 * anyway. Returns the prompts it answered.
 */
async function reloadOnceSaved(page: Page, saved: () => Promise<boolean>) {
  const prompts: string[] = [];
  const answer = async (dialog: Dialog) => {
    prompts.push(dialog.type());
    await expect.poll(saved, { timeout: 120_000 }).toBe(true);
    await dialog.accept();
  };
  page.on("dialog", answer);
  try {
    await page.reload({ timeout: 120_000 });
  } finally {
    page.off("dialog", answer);
  }
  return prompts;
}

/** How long the first save took to leave the browser and to reach the database, in the report. */
function record(what: string, pressed: number, sent: number, saved: number) {
  test.info().annotations.push({
    type: "first save",
    description: `${what}: sent ${sent - pressed} ms after the press, in the database ${saved - pressed} ms after it`,
  });
}

/** Reload, as the page's own script asks for it: the browser runs beforeunload first, and may ask. */
async function tryToReload(page: Page) {
  // Without a prompt the page goes, and the call can lose its page as it answers.
  await page.evaluate(() => location.reload()).catch(() => {});
}

test.describe("a change still saving when the page reloads", () => {
  test.skip(
    !process.env.LANE_E2E_DB_DELAY_MS,
    "Needs LANE_E2E_DB_DELAY_MS, so the save is still in flight when the reload starts.",
  );

  test("Subscribe asks before the reload; staying lets it save, and the next reload says Unsubscribe", async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    const team = await createRoleWorkspace(browser, "Reload Harbour", ["admin", "member"]);
    try {
      const { admin, member } = team.people;
      // The Member's Request: its Requester is subscribed by filing it, the Admin isn't.
      const id = await seedRoleRequest(team.orgId, member, "Mina's request", { prd: true });
      const page = admin.page;
      await page.setViewportSize({ width: 1440, height: 900 });
      // Every page load waits on the slowed database.
      page.setDefaultNavigationTimeout(90_000);
      await openRequest(page, id, "Mina's request");
      const subscribe = button(page, "Subscribe");
      await hydrated(subscribe);
      const prompts = stayWhenAsked(page);
      // setRequestSubscription(id, true, context)
      const saved = answered(page, `["${id}",true,`);

      await subscribe.click();
      await expect(button(page, "Unsubscribe")).toBeVisible();
      await tryToReload(page);
      await expect.poll(() => prompts).toEqual(["beforeunload"]);
      await expect(button(page, "Unsubscribe")).toBeVisible();

      // The save answers; then nothing is saving, so the reload doesn't ask, and the page reads it.
      expect((await saved).ok()).toBe(true);
      expect(await subscriptionOf(id, admin)).toBe("subscribed");
      await page.reload();
      await expect(button(page, "Unsubscribe")).toBeVisible({ timeout: 60_000 });
      expect(prompts).toEqual(["beforeunload"]);
    } finally {
      await team.close();
    }
  });

  test("a Priority picked in the side panel asks before the reload; staying lets it save, and the next reload shows it", async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    const team = await createRoleWorkspace(browser, "Reload Harbour", ["admin", "member"]);
    try {
      const { admin, member } = team.people;
      const id = await seedRoleRequest(team.orgId, member, "Mina's request", { prd: true });
      const page = admin.page;
      await page.setViewportSize({ width: 1440, height: 900 });
      page.setDefaultNavigationTimeout(90_000);
      await openRequest(page, id, "Mina's request");
      const picker = panelPriority(page);
      await hydrated(picker);
      await expect(picker).toHaveAccessibleName("Priority: No priority");
      const prompts = stayWhenAsked(page);
      // setRequestPriority(id, "high", context)
      const saved = answered(page, `["${id}","high",`);

      await picker.click();
      await page.getByRole("option", { name: "High", exact: true }).click();
      await expect(picker).toHaveAccessibleName("Priority: High");
      await tryToReload(page);
      await expect.poll(() => prompts).toEqual(["beforeunload"]);
      await expect(picker).toHaveAccessibleName("Priority: High");

      expect((await saved).ok()).toBe(true);
      expect(await priorityOf(id)).toBe("high");
      await page.reload();
      await expect(panelPriority(page)).toHaveAccessibleName("Priority: High", { timeout: 60_000 });
      expect(prompts).toEqual(["beforeunload"]);
    } finally {
      await team.close();
    }
  });

  test("Subscribe pressed as the Request opens leaves at once, and Reload in the prompt keeps it", async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    const team = await createRoleWorkspace(browser, "Reload Harbour", ["admin", "member"]);
    try {
      const { admin, member } = team.people;
      const id = await seedRoleRequest(team.orgId, member, "Mina's request", { prd: true });
      const page = admin.page;
      await page.setViewportSize({ width: 1440, height: 900 });
      page.setDefaultNavigationTimeout(120_000);
      await openRequest(page, id, "Mina's request");
      const subscribe = button(page, "Subscribe");
      await hydrated(subscribe);
      const isSaved = async () => (await subscriptionOf(id, admin)) === "subscribed";
      // setRequestSubscription(id, true, context)
      const sent = sentAt(page, `["${id}",true,`);

      const pressed = Date.now();
      await subscribe.click();
      const saved = savedAt(isSaved);
      // The page's own reads are still out as it opens: the save doesn't wait for them.
      const leftAt = await sent;
      const prompts = await reloadOnceSaved(page, isSaved);
      record("Subscribe", pressed, leftAt, await saved);
      expect(leftAt - pressed).toBeLessThan(5_000);
      expect(prompts).toEqual(["beforeunload"]);
      await expect(button(page, "Unsubscribe")).toBeVisible({ timeout: 60_000 });
    } finally {
      await team.close();
    }
  });

  test("a Priority picked as the Request opens leaves at once, and Reload in the prompt keeps it", async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    const team = await createRoleWorkspace(browser, "Reload Harbour", ["admin", "member"]);
    try {
      const { admin, member } = team.people;
      const id = await seedRoleRequest(team.orgId, member, "Mina's request", { prd: true });
      const page = admin.page;
      await page.setViewportSize({ width: 1440, height: 900 });
      page.setDefaultNavigationTimeout(120_000);
      await openRequest(page, id, "Mina's request");
      const picker = panelPriority(page);
      await hydrated(picker);
      const isSaved = async () => (await priorityOf(id)) === "high";
      // setRequestPriority(id, "high", context)
      const sent = sentAt(page, `["${id}","high",`);

      await picker.click();
      const pressed = Date.now();
      await page.getByRole("option", { name: "High", exact: true }).click();
      const saved = savedAt(isSaved);
      const leftAt = await sent;
      const prompts = await reloadOnceSaved(page, isSaved);
      record("Priority", pressed, leftAt, await saved);
      expect(leftAt - pressed).toBeLessThan(5_000);
      expect(prompts).toEqual(["beforeunload"]);
      await expect(panelPriority(page)).toHaveAccessibleName("Priority: High", { timeout: 60_000 });
    } finally {
      await team.close();
    }
  });
});
