import { randomUUID } from "node:crypto";
import { expect, test, type Locator } from "./helpers/test";

import { cleanupTestWorkspace, e2eDatabase } from "./helpers/cleanup";
import { provisionAndSignIn } from "./helpers/auth";
import { seedConversionStarter, seedMetricDefinitions } from "./helpers/metric-definitions";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { aiReviewStandIn } from "../src/lib/ai-review-stand-in";

// 2026-12-12 (journey-create-to-pickup §4.2): the AI gate refuses text no reasonable reader could understand. Nothing
// is saved and no review is signed; the composer stays on the form with the text kept, says so, and puts focus on the
// Description. Edited into a real problem, the review goes ahead. The gate's local stand-in (#579) answers Unclear for
// a title starting "asdf" and Solution for one starting "Make the button" (src/lib/ai-review-stand-in.ts), so this
// runs only on a local database without KV.

const localStandIn = aiReviewStandIn({
  ...process.env,
  BETTER_AUTH_URL: new URL(process.env.E2E_BASE_URL || "http://localhost:3100").origin,
});

const MASHED = { title: "asdf qwer", description: "lkjh poiu zxcv mnbv qwerty uiop asdfgh" };
const REAL = {
  title: "Checkout drop-off on mobile",
  description: "About 40% of mobile buyers leave at the payment step because they can’t find how to pay.",
};
const NOTICE_BODY = "Say who has the problem and what goes wrong for them. Then review again. Your text is still here.";

async function requestCount(orgId: string): Promise<number> {
  const sql = e2eDatabase();
  try {
    const [{ count }] = await sql<
      { count: number }[]
    >`SELECT count(*)::int AS count FROM requests WHERE org_id = ${orgId}`;
    return count;
  } finally {
    await sql.end();
  }
}

/** The refusal as the composer shows it: the warning, the typing kept and focus on the Description. */
async function expectRefused(form: Locator, typed: { title: string; description: string }) {
  const notice = form.getByRole("status").filter({ hasText: "Lane couldn’t tell what this is about" });
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(notice).toContainText(NOTICE_BODY);
  await expect(form.getByRole("textbox", { name: "Description", exact: true })).toBeFocused();
  // Seen where focus lands, not below the fold at the foot of the form (staging walk on efbfe1c3, 2026-12-12).
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(form.getByRole("textbox", { name: "Request title", exact: true })).toHaveValue(typed.title);
  await expect(form.getByRole("textbox", { name: "Description", exact: true })).toHaveValue(typed.description);
}

async function withUser(label: string, run: (user: TestUser) => Promise<void>) {
  const user = await createTestUser(label);
  try {
    await run(user);
  } finally {
    try {
      await cleanupTestWorkspace(user.id);
    } finally {
      await deleteTestUser(user.id);
    }
  }
}

test.beforeEach(() => {
  test.skip(
    !localStandIn,
    "Needs the gate's local stand-in (LANE_E2E_LOCAL_DATABASE=1, a local lane_test_* database, no KV), whose answers are fixed.",
  );
});

test("the gate refuses text nobody could read, keeps it with focus on the Description, then reviews the real problem", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await withUser("intake-unclear", async (user) => {
    const orgId = await provisionAndSignIn(page, user, {
      name: "Una Unclear",
      workspaceName: "Lane E2E Unclear",
      role: "pm",
    });
    await seedMetricDefinitions(orgId, user.id);
    const composer = page.getByRole("dialog", { name: "New Request", exact: true });

    await page.goto("/");
    await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
    await page.keyboard.press("c");
    const title = composer.getByRole("textbox", { name: "Request title", exact: true });
    const description = composer.getByRole("textbox", { name: "Description", exact: true });
    await expect(title).toBeFocused();
    await title.fill(MASHED.title);
    await description.fill(MASHED.description);
    await composer.getByRole("radio", { name: "Metric", exact: true }).click();
    await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
    await page.getByRole("option", { name: "Conversion rate", exact: true }).first().click();
    await composer.getByRole("spinbutton", { name: "Current value", exact: true }).fill("62");

    await composer.getByRole("button", { name: "Review Request", exact: true }).click();
    await expectRefused(composer, MASHED);
    await expect(composer.getByRole("button", { name: "Create Request", exact: true })).toHaveCount(0);
    expect(await requestCount(orgId)).toBe(0);

    await title.fill(REAL.title);
    await description.fill(REAL.description);
    await composer.getByRole("button", { name: "Review Request", exact: true }).click();
    await expect(composer.getByRole("button", { name: "Create Request", exact: true })).toBeVisible({
      timeout: 45_000,
    });
    await expect(composer.getByText("Lane couldn’t tell what this is about")).toHaveCount(0);
  });
});

// 2026-12-12 (§4.2): a solution is reframed, and the review tells the requester to start with the problem. The
// stand-in answers Solution for a title starting "Make the button".
test("a solution is reframed, and the review says to start with the problem, read with the focused heading", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await withUser("intake-solution", async (user) => {
    const orgId = await provisionAndSignIn(page, user, {
      name: "Sol Solution",
      workspaceName: "Lane E2E Solution",
      role: "pm",
    });
    await seedMetricDefinitions(orgId, user.id);
    const composer = page.getByRole("dialog", { name: "New Request", exact: true });

    await page.goto("/");
    await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
    await page.keyboard.press("c");
    const title = composer.getByRole("textbox", { name: "Request title", exact: true });
    await expect(title).toBeFocused();
    await title.fill("Make the button bigger");
    await composer
      .getByRole("textbox", { name: "Description", exact: true })
      .fill("Make the pay button bigger on the checkout page.");
    await composer.getByRole("radio", { name: "Metric", exact: true }).click();
    await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
    await page.getByRole("option", { name: "Conversion rate", exact: true }).first().click();
    await composer.getByRole("spinbutton", { name: "Current value", exact: true }).fill("62");
    await composer.getByRole("button", { name: "Review Request", exact: true }).click();

    const heading = composer.getByRole("heading", { name: "Review Request", exact: true });
    await expect(composer.getByRole("button", { name: "Create Request", exact: true })).toBeVisible({
      timeout: 45_000,
    });
    const notice = composer.getByRole("note").filter({ hasText: "This is a solution, not a problem" });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(
      "Describe the problem first: who is affected and what goes wrong. Lane rewrote yours as a problem below. Check it, then create the Request.",
    );
    await expect(heading).toBeFocused();
    await expect(heading).toHaveAccessibleDescription(/This is a solution, not a problem/);
    await expect(composer.getByRole("textbox", { name: "Problem to solve", exact: true })).toHaveValue(
      "Buyers can’t find how to pay at checkout.",
    );
    await expect(composer.getByText("Your original Request", { exact: true })).toBeVisible();
  });
});

test("Edit Request's re-check refuses unclear text the same way and keeps the saved Request", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await withUser("edit-unclear", async (user) => {
    const orgId = await provisionAndSignIn(page, user, { name: "Eli Edit", workspaceName: "Lane E2E Edit unclear" });
    const id = randomUUID();
    const sql = e2eDatabase();
    try {
      await seedConversionStarter(sql, orgId);
      await sql`INSERT INTO requests ${sql({
        id,
        org_id: orgId,
        title: REAL.title,
        description: REAL.description,
        created_by: user.id,
        classification: "problem",
        expected_impact: sql.json({
          kind: "measurement",
          version: 4,
          primary: {
            key: "conversion",
            name: "",
            unit: "percent",
            current: 62,
            target: 80,
            noBaseline: false,
            check: "",
          },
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
        }),
      })}`;
    } finally {
      await sql.end();
    }

    await page.goto(`/requests/${id}`);
    await page.locator('[data-slot="page-strip"]').getByRole("button", { name: "Edit Request", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Edit Request" });
    await expect(editor.getByRole("textbox", { name: "Request title" })).toBeVisible({ timeout: 20_000 });
    await editor.getByRole("textbox", { name: "Request title", exact: true }).fill(MASHED.title);
    await editor.getByRole("textbox", { name: "Description", exact: true }).fill(MASHED.description);
    await editor.getByRole("button", { name: "Review Request", exact: true }).click();
    await expectRefused(editor, MASHED);

    const sql2 = e2eDatabase();
    try {
      const [saved] = await sql2<{ title: string; classification: string }[]>`
        SELECT title, classification FROM requests WHERE id = ${id}`;
      expect(saved).toEqual({ title: REAL.title, classification: "problem" });
    } finally {
      await sql2.end();
    }
  });
});
