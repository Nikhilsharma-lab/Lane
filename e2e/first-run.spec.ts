import { expect, test, type Locator } from "./helpers/test";

import { cleanupTestWorkspace, e2eDatabase, provisionTestWorkspace } from "./helpers/cleanup";
import { nextActionResponse } from "./helpers/action-response";
import { registerBrowserTestOrganization, testEmail } from "./helpers/fixtures";
import { seedMetricDefinitions } from "./helpers/metric-definitions";
import { servesProductionBuild } from "./helpers/production-build";
import { createTestUser, deleteTestUser, readTestSession, signInTestUser } from "./helpers/test-user";
import { addTestMember } from "./helpers/workspaces";

// The guide's Free Requests line before the first Request: all 4 left on a clean database; some left and shared
// with another resend.dev workspace, which used the rest (3fad2ccf); or none left, used by that workspace.
const FREE_LINE =
  /^(?:([1-4]) of 4 Free Requests left\.(?: They are shared with another workspace from resend\.dev, which used ([1-3])\.)?|The Free Requests for resend\.dev were already used by another workspace\.)$/;
const ALL_USED_WITH_ANOTHER =
  "This workspace and another from resend.dev have used the 4 Free Requests for resend.dev.";

/** The line once this workspace has filed one Request (billing isn't enforced, so the 5th is still filed). */
function freeLineAfterFiling(before: string) {
  const [, left, usedElsewhere] = before.match(FREE_LINE)!;
  if (!left) return ALL_USED_WITH_ANOTHER;
  const leftAfter = Number(left) - 1;
  if (!usedElsewhere) return `${leftAfter} of 4 Free Requests left.`;
  if (leftAfter === 0) return ALL_USED_WITH_ANOTHER;
  return `${leftAfter} of 4 Free Requests left. They are shared with another workspace from resend.dev, which used ${usedElsewhere}.`;
}

/** Whether the person's first run in the workspace is saved as finished. */
async function finishedFirstRun(orgId: string, userId: string) {
  const sql = e2eDatabase();
  try {
    const [row] = await sql<
      { completed_at: Date | null }[]
    >`select completed_at from first_run_progress where org_id = ${orgId} and user_id = ${userId}`;
    return Boolean(row?.completed_at);
  } finally {
    await sql.end();
  }
}

// #217 (spec #195, item 6): one browser walkthrough of a new team's first run. Prior art: onboarding.spec.ts
// (creating the workspace on Onboarding) and request-outcome.spec.ts (a Request through the real app).
// Hosted gate: needs migrations 0035–0050 on Lane Staging (the Metrics library, Free Requests and first-run
// progress); until then it runs only against a local database by hand. The Request goes through the real
// problem check (the AI gate), so the staging Anthropic key is used once.
test("a new team's first run: create a workspace, follow the guide, file a Request with a library metric and a Reviewer, see the Free Requests left", async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const founder = await createTestUser("first-run-founder");
  const teammate = await createTestUser("first-run-teammate");
  const workspaceName = `Lane E2E First run ${Date.now()}`;

  try {
    // Create the workspace and pick a profile label: the onboarding that was already there.
    await signInTestUser(page, founder);
    await page.goto("/onboarding");
    await page.getByLabel("Workspace name").fill(workspaceName);
    await page.getByRole("button", { name: "Create workspace", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Choose your role" })).toBeVisible();
    const orgId = (await readTestSession(page))!.orgId!;
    await registerBrowserTestOrganization(orgId, founder.id, workspaceName);
    await page.getByRole("radio", { name: "PM" }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL("/");

    // A teammate is in the workspace, so they can be picked as a Reviewer; the empty library (#530) gets a metric to pick.
    await addTestMember(orgId, teammate.id, "member");
    await seedMetricDefinitions(orgId, founder.id);
    const sql = e2eDatabase();
    try {
      await sql`update profiles set full_name = 'Riley Reviewer' where id = ${teammate.id}`;
    } finally {
      await sql.end();
    }

    // The first run is the empty workspace's welcome, one step at a time, with no sample data.
    // The composer's idle preload marks a hydrated page, so the guide's buttons answer clicks.
    const hydrated = () => expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
    // The one on screen: just after a load its streamed copy can still be in the page, hidden.
    const guide = page.locator("[data-first-run='first_request']").filter({ visible: true });
    await hydrated();
    await expect(guide.getByRole("heading", { name: "File your first Request" })).toBeVisible();
    await expect(guide.getByRole("progressbar")).toHaveAccessibleName("Step 1 of 5: Start with the problem");
    await expect(guide).toContainText("Lane checks the framing");
    await expect(page.getByRole("heading", { name: "No Requests yet" })).toHaveCount(0);
    await guide.getByRole("button", { name: "Next step" }).click();
    await expect(guide.getByRole("progressbar")).toHaveAccessibleName("Step 2 of 5: Set the goal");
    await expect(guide.getByRole("link", { name: "Open the Metrics library" })).toHaveAttribute(
      "href",
      "/settings/metrics",
    );

    // Progress is saved for this person: a reload resumes at the step they reached.
    await page.waitForTimeout(1_000);
    await page.reload();
    await expect(guide.getByRole("progressbar")).toHaveAccessibleName("Step 2 of 5: Set the goal");
    await hydrated();
    await guide.getByRole("button", { name: "Next step" }).click();
    await expect(guide.getByRole("heading", { name: "Ask Reviewers" })).toBeVisible();
    await expect(guide).toContainText("Looks good or Raise a concern");
    // Teammates can be invited from the first run (the one email goes to Resend's test recipient).
    const invite = guide.getByRole("form", { name: "Invite teammates" });
    await invite.getByLabel("Email address").fill(testEmail("first-run-invitee"));
    await invite.getByRole("button", { name: "Send invitation" }).click();
    await expect(invite.getByRole("status")).toContainText("as a Member.");

    // Free Requests belong to the creator's company domain (#213). Every e2e person is at resend.dev, so on a
    // shared database another fixture workspace may already have used some or all of them; the guide says so.
    await guide.getByRole("button", { name: "Next step" }).click();
    const freeLine = guide.getByText(/Free Requests (left|for resend\.dev were already used)/);
    await expect(freeLine).toHaveText(FREE_LINE);
    const freeAfterFiling = freeLineAfterFiling((await freeLine.textContent())!);
    await guide.getByRole("button", { name: "Next step" }).click();
    await expect(guide.getByRole("heading", { name: "Release and Result due" })).toBeVisible();
    await expect(guide).toContainText("Lane brings you back");

    // File the first Request from the guide: the composer explains each part as it goes.
    await guide.getByRole("link", { name: "File your first Request" }).click();
    const composer = page.getByRole("dialog", { name: "New Request" });
    await expect(composer.locator("[data-first-run-hint]").first()).toBeVisible();
    await page.locator("#intake-title").fill("Returning customers lose their card details after a checkout error");
    await page
      .locator("#intake-description")
      .fill(
        "When a payment fails with a recoverable error, returning customers have to type their card details again, and many give up.",
      );
    await composer.getByRole("radio", { name: "Metric", exact: true }).click();
    await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Choose a metric" })
      .getByRole("option", { name: "Conversion rate", exact: true })
      // The library's definition, listed above the Standard metric of the same name (#529).
      .first()
      .click();
    await composer.getByRole("spinbutton", { name: "Current value" }).fill("62");
    await composer.getByRole("spinbutton", { name: /^Goal after release/ }).fill("80");
    await composer.getByRole("button", { name: "Reviewers", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Reviewers", exact: true })
      .getByRole("option", { name: "Riley Reviewer" })
      .click();
    await page.keyboard.press("Escape");
    await expect(page.locator("#intake-reviewers")).toHaveAccessibleName("Reviewers: Riley Reviewer");
    await composer.getByRole("button", { name: "Review Request", exact: true }).click();
    await composer.getByRole("button", { name: "Create Request", exact: true }).click({ timeout: 60_000 });
    await expect(composer).toBeHidden({ timeout: 60_000 });

    // The guide says what happens next, with the Free Requests left.
    const filed = page.locator("[data-first-run-filed]");
    await expect(filed.getByRole("heading", { name: "Your first Request is filed" })).toBeVisible({ timeout: 30_000 });
    await expect(filed).toContainText(freeAfterFiling);
    await expect(page.getByRole("link", { name: /Returning customers lose their card details/ })).toBeVisible();
    await filed.getByRole("button", { name: "Finish the guide" }).click();
    await expect(filed).toHaveCount(0);

    // The teammate who joined gets the short first run that shows their Inbox, with the review waiting.
    const context = await browser.newContext();
    try {
      const teammatePage = await context.newPage();
      await signInTestUser(teammatePage, teammate, orgId);
      await teammatePage.goto("/");
      const joined = teammatePage.locator("[data-first-run='joined']");
      await expect(joined.getByRole("heading", { name: `Welcome to ${workspaceName}` })).toBeVisible();
      await expect(teammatePage.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
      await joined.getByRole("link", { name: "Open your Inbox" }).click();
      await expect(teammatePage).toHaveURL("/inbox");
      await expect(teammatePage.getByRole("region", { name: /^Needs you/ })).toContainText(
        "Returning customers lose their card details",
      );
      // Opening the Inbox finishes the first run in the background; loading another page before it is saved would end it.
      await expect.poll(() => finishedFirstRun(orgId, teammate.id)).toBe(true);
      await teammatePage.goto("/");
      await expect(teammatePage.locator("[data-first-run]")).toHaveCount(0);
    } finally {
      await context.close();
    }

    // Found again from help: the account menu's First-run guide.
    await page.locator("#lane-sidebar").getByRole("button").first().click();
    await page.getByRole("menuitem", { name: "First-run guide" }).click();
    await expect(page.locator("[data-first-run='first_request']")).toBeVisible({ timeout: 30_000 });
  } finally {
    await cleanupTestWorkspace(founder.id);
    await deleteTestUser(founder.id);
    await deleteTestUser(teammate.id);
  }
});

// Build 5.5 of #256 (#276): the first Request guide's steps, as a keyboard and pointer user meets them. A210: every
// step change puts focus on the new step's heading. A217: the card is anchored to the top, so it doesn't jump between
// steps. A218 and A219: Lane's own words for the invitation and the goal. A220: Back then reload reopens at the step
// left on. A234: the invite form's code loads on the live build.
test("the first Request guide reopens at the step left on, even after Back, and focuses each step's heading (A210, A217–A220, A234)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const user = await createTestUser("first-run-resume");
  const missing: string[] = [];
  page.on("response", (response) => {
    if (response.status() === 404 && new URL(response.url()).pathname.startsWith("/_next/"))
      missing.push(response.url());
  });
  try {
    const orgId = await provisionTestWorkspace({
      userId: user.id,
      email: user.email,
      name: "Resume Tester",
      workspaceName: "#276 first-run resume",
      freshFirstRun: true,
    });
    await signInTestUser(page, user, orgId);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const hydrated = () => expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
    await hydrated();
    const guide = page.getByRole("region", { name: "File your first Request", exact: true });
    const stepHeading = guide.locator("[data-first-run-step] h3");
    const progress = guide.getByRole("progressbar");
    const next = guide.getByRole("button", { name: "Next step", exact: true });
    const back = guide.getByRole("button", { name: "Back", exact: true });
    const top = async () => (await guide.boundingBox())!.y;
    await expect(progress).toHaveAccessibleName("Step 1 of 5: Start with the problem");
    const firstTop = await top();

    await next.click();
    await expect(progress).toHaveAccessibleName("Step 2 of 5: Set the goal");
    await expect(stepHeading).toHaveText("Set the goal");
    await expect(stepHeading).toBeFocused();
    await expect(guide.locator("[data-first-run-step] p").first()).toHaveText(
      "Set the goal: pick the metric you expect to move, where it is now and where you expect it to go. Not in the list? Add it from the picker. If the work has nothing to measure, say why instead.",
    );
    expect(await top()).toBe(firstTop);

    await next.click();
    await expect(stepHeading).toHaveText("Ask Reviewers");
    await expect(stepHeading).toBeFocused();
    const invite = guide.getByRole("form", { name: "Invite teammates" });
    await expect(invite).toContainText(
      "Lane emails them an invitation to this workspace. Once they join, you can pick them as Reviewers.",
    );
    await expect(invite).toContainText("Member · Paid seat");
    await expect(invite).not.toContainText("Clerk");
    await expect(invite).not.toContainText("Reviewer:");
    expect(await top()).toBe(firstTop);

    // Back saves the step on screen, so a reload reopens there, not at the furthest step.
    const saving = await nextActionResponse(
      page,
      (request) =>
        request.method() === "POST" &&
        Boolean(request.headers()["next-action"]) &&
        (request.postData() ?? "").includes("back"),
    );
    await back.click();
    await expect(stepHeading).toHaveText("Set the goal");
    await expect(stepHeading).toBeFocused();
    expect(await top()).toBe(firstTop);
    expect((await saving.delivered()).ok).toBe(true);
    await page.reload();
    await expect(progress).toHaveAccessibleName("Step 2 of 5: Set the goal");
    await hydrated();

    // Moving on still saves: a reload after Next reopens at the next step.
    const savedNext = await nextActionResponse(
      page,
      (request) => request.method() === "POST" && Boolean(request.headers()["next-action"]),
    );
    await next.click();
    await expect(stepHeading).toBeFocused();
    expect((await savedNext.delivered()).ok).toBe(true);
    await page.reload();
    await expect(progress).toHaveAccessibleName("Step 3 of 5: Ask Reviewers");
    await expect(guide.getByRole("form", { name: "Invite teammates" })).toBeVisible();
    // #545: `next dev` names the invite form's file one way in the server's page and another in the browser, so the
    // page asks for a file dev never wrote. Only a production build's file names are the ones that ship.
    if (servesProductionBuild()) expect(missing).toEqual([]);
  } finally {
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});

/** The guide footer's buttons as rows, top to bottom, with each button's width, and the footer's inner width. */
async function footerRows(guide: Locator) {
  return guide.evaluate((section) => {
    const actions = section.querySelector<HTMLElement>("[data-first-run-actions]")!;
    const style = getComputedStyle(actions);
    const inner = actions.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const rows = new Map<number, { name: string; width: number }[]>();
    for (const control of actions.querySelectorAll<HTMLElement>("a, button")) {
      const box = control.getBoundingClientRect();
      const top = Math.round(box.top);
      rows.set(top, [...(rows.get(top) ?? []), { name: control.textContent ?? "", width: Math.round(box.width) }]);
    }
    return { inner: Math.round(inner), rows: [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row) };
  });
}

// #702 (L12, Nikhil's call on #702): on a 390px phone the footer's buttons don't fit one line. File your first Request
// takes a full-width row of its own below, and every other button shares the one row above it. Intake's guide has no
// File button, so its buttons share one row.
test("at 390 the guide's File button takes its own full-width row, under the others on one row; Intake's share one row", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const user = await createTestUser("first-run-phone-footer");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const orgId = await provisionTestWorkspace({
      userId: user.id,
      email: user.email,
      name: "Footer Tester",
      workspaceName: "#702 guide footer",
      freshFirstRun: true,
    });
    const page = await context.newPage();
    await signInTestUser(page, user, orgId);
    const guide = page.getByRole("region", { name: "File your first Request", exact: true });
    const progress = guide.getByRole("progressbar");
    const next = guide.getByRole("button", { name: "Next step", exact: true });

    await page.goto("/");
    await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
    for (const step of [1, 2, 3, 4, 5]) {
      await expect(progress).toHaveAccessibleName(new RegExp(`^Step ${step} of 5`));
      const { inner, rows } = await footerRows(guide);
      const label = `step ${step}: ${JSON.stringify(rows)}`;
      expect(rows, label).toHaveLength(2);
      expect(rows[1], label).toEqual([{ name: "File your first Request", width: inner }]);
      expect(rows[0].length, label).toBeGreaterThan(1);
      if (step < 5) await next.click();
    }

    await page.goto("/intake");
    await expect(guide).toBeVisible({ timeout: 30_000 });
    const { rows } = await footerRows(guide);
    expect(rows, `Intake: ${JSON.stringify(rows)}`).toHaveLength(1);
    expect(rows[0].map((button) => button.name)).not.toContain("File your first Request");
  } finally {
    await context.close();
    await cleanupTestWorkspace(user.id);
    await deleteTestUser(user.id);
  }
});
