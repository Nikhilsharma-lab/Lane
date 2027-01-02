import { expect, test, type Page } from "./helpers/test";
import { createReviewTeam, createRequestThroughIntake, type ReviewTeam } from "./helpers/reviewers";
import { removeTestMember, setTestMemberRole } from "./helpers/workspaces";
import {
  activity,
  answerIsItLive,
  chooseJourneyMore,
  expectStage,
  journeyPopup,
  stepActions,
  streamRow,
} from "./helpers/journey";
import { expectOpenFormSurvivesReturn, observeJourneyReads } from "./helpers/journey-refresh";

// Hosted acceptance gate: requires verified backup and staging migrations 0028–0034 (#127 adds 0034).
// Fixtures are retained with receipts by createReviewTeam, never silently erased.
// A hosted run cannot reach a real measurement deadline (exposure cannot predate today's agreement), so measured
// closure, the due-date gate and guardrail results are proven with a controlled clock in outcome-actions-closing.test.ts
// (Storybook was removed). This journey covers exception, correction, follow-up and transfer.
async function releasedRequest(team: ReviewTeam, page: Page, title: string) {
  const request = await createRequestThroughIntake(team, title, { windowDays: 14 });
  const path = `/requests/${request.id}`;
  await page.goto(path);
  await page.getByRole("button", { name: "Pick up", exact: true }).click();
  // Wait for the saved pickup before reloading, or the reload can cancel it.
  await expect(
    page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeEnabled({ timeout: 20_000 });
  await page.reload();
  await page
    .locator('[data-slot="request-lifecycle-actions"]:visible')
    .getByRole("button", { name: "Mark Done", exact: true })
    .click();
  // "Is it live?" → Not yet: the Request stays Done, its Undo comes back, and the step after the stream offers the
  // release instead (#721), with no release drawn before it happens.
  await answerIsItLive(page, "not yet");
  await expect(
    page.getByRole("region", { name: /^Messages/ }).getByRole("button", { name: "Undo", exact: true }),
  ).toBeVisible();
  await page.reload();
  const release = activity(page);
  await expectStage(page.getByRole("main"), "done");
  await expect(streamRow(page, "recorded the release")).toHaveCount(0);
  await stepActions(page).getByRole("button", { name: "Record release", exact: true }).click();
  // #277: the release form opens in its Journey popup, dated today and starting from the goal's current value.
  const form = journeyPopup(page, "Record release");
  await expect(form.getByLabel("Value before release (%)", { exact: true })).toHaveValue("62");
  await form.getByLabel("Release evidence", { exact: true }).fill("Staging acceptance: agreed audience exposure log");
  await form.getByRole("checkbox", { name: "The agreed audience received this work" }).check();
  await form.getByRole("button", { name: "Mark as released" }).click();
  await expect(streamRow(page, "recorded the release")).toContainText(
    "Evidence: Staging acceptance: agreed audience exposure log",
    { timeout: 20_000 },
  );
  await expect(release.getByRole("heading", { name: "Activity", exact: true })).toBeFocused();
  // #719, #721: the meta line under the title is the one place that counts down.
  await expect(page.getByRole("main").locator("[data-detail-meta-line]")).toContainText(
    /Measuring\s*until \d{1,2} \w{3}( \d{4})? · due in 14 days/,
  );
  return path;
}
test("Is it live? Not yet keeps Undo; exception closure, correction, follow-up and handover survive reloads", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(900_000);
  const team = await createReviewTeam(browser, page);
  try {
    for (const width of [1440, 390])
      for (const colorScheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        const path = await releasedRequest(team, page, `${width} ${colorScheme}: outcome acceptance`);
        const outcome = page.getByRole("region", { name: "Activity", exact: true });
        // Before the result is due the step shows no greyed Close Request; the bar says when Close opens (#699, #718).
        await expect(outcome.getByRole("button", { name: "Close Request", exact: true })).toHaveCount(0);
        // Follow-up first: the original keeps its obligation and the follow-up is reviewed afresh.
        await outcome.getByRole("button", { name: "Create follow-up Request", exact: true }).click();
        const followUp = journeyPopup(page, "Create follow-up Request");
        await followUp.getByLabel("What changed and why").fill("Acceptance: mobile checkout needs the same fix");
        await followUp.getByRole("button", { name: "Create follow-up Request" }).dblclick();
        await page.waitForURL((url) => !url.pathname.endsWith(path));
        // #721: the follow-up's stream starts with who requested it and why.
        await expect(streamRow(page, "requested this")).toContainText("Acceptance: mobile checkout needs the same fix");
        // #534: a Follow-up starts without a PRD, so its PRD section says what pickup needs (#719: no Alert).
        await expect(page.getByRole("region", { name: "PRD or brief", exact: true })).toContainText(
          "Needed before this can be picked up.",
        );
        // #719: the follow-up's meta line names its Original Request.
        await expect(page.getByRole("main").locator("[data-detail-meta-line]")).toContainText(`Follow-up of LAN-`);
        const reads = await observeJourneyReads(page, path.split("/").at(-1)!, team.orgId);
        await reads.focusRefresh();
        // Back on the original: its Activity lists no follow-ups (the side panel's tree does, #720).
        await expect(outcome).not.toContainText("Follow-ups");
        // Closing without a result by keyboard, early, with a reason and no invented numbers.
        // #278: it sits first in Measuring's More menu, which the keyboard opens onto it.
        await outcome.getByRole("button", { name: "More", exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("menuitem", { name: "Close without a result", exact: true })).toBeFocused();
        await page.keyboard.press("Enter");
        const closing = journeyPopup(page, "Close without a result");
        await closing.getByRole("combobox", { name: "Why" }).click();
        await page.getByRole("option", { name: "Rolled back" }).click();
        // In the phone panel the menu hands focus back to its button as it finishes leaving; type after that.
        await expect(page.getByRole("listbox")).toHaveCount(0);
        await closing.getByLabel("Details (optional)").fill("Acceptance: rolled back after payment errors");
        await expectOpenFormSurvivesReturn(
          page,
          reads,
          closing.getByLabel("Details (optional)"),
          "Acceptance: rolled back after payment errors",
        );
        await closing.getByRole("button", { name: "Close without a result", exact: true }).press("Enter");
        // Wait for the saved closure before reloading; reloading earlier can cancel the save.
        await expect(streamRow(page, "closed it without a result")).toBeVisible({ timeout: 20_000 });
        await expect(closing).toHaveCount(0);
        await expect(outcome.getByRole("heading", { name: "Activity", exact: true })).toBeFocused();
        await page.reload();
        await expect(streamRow(page, "closed it without a result")).toBeVisible();
        await expect(outcome).not.toContainText("Closed Requests can’t be reopened.");
        await expect(streamRow(page, "recorded the release")).toBeVisible();
        await expect(outcome.getByRole("button", { name: "Correct release" })).toHaveCount(0);
        await outcome.getByRole("button", { name: "Add correction" }).click();
        const correcting = journeyPopup(page, "Add correction");
        await correcting.getByRole("combobox", { name: "What needs correcting" }).click();
        await page.getByRole("option", { name: "Reason", exact: true }).click();
        await expect(page.getByRole("listbox")).toHaveCount(0);
        await correcting.getByLabel("Correction", { exact: true }).fill("Rolled back after checkout timeouts");
        await correcting.getByLabel("Correction reason").fill("Acceptance: wrong cause recorded");
        await expectOpenFormSurvivesReturn(
          page,
          reads,
          correcting.getByLabel("Correction", { exact: true }),
          "Rolled back after checkout timeouts",
        );
        await correcting.getByRole("button", { name: "Save correction" }).press("Enter");
        // Decision 6: a closure correction is its own row, with the correction and its reason.
        const corrected = streamRow(page, "corrected the reason");
        await expect(corrected).toContainText("Rolled back after checkout timeouts", { timeout: 20_000 });
        await expect(corrected).toContainText("Reason: Acceptance: wrong cause recorded.");
        await expect(correcting).toHaveCount(0);
        await expect(outcome.getByRole("heading", { name: "Activity", exact: true })).toBeFocused();
        reads.stop();
        await page.reload();
        await expect(streamRow(page, "corrected the reason")).toContainText("Rolled back after checkout timeouts");
        // #719: the Goal holds the closure near the top: no result, its reason in the Result's place.
        const goal = page.getByRole("region", { name: "Goal", exact: true });
        await expect(goal).toContainText("Result Closed without a result: Rolled back");
        await expect(goal.getByText("Acceptance: rolled back after payment errors", { exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await testInfo.attach(`outcome-${width}-${colorScheme}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });
      }
    // Transfer: the former owner loses authority; the new owner closes.
    const path = await releasedRequest(team, page, "Outcome transfer acceptance");
    await setTestMemberRole(team.orgId, team.users[1].id, "admin");
    await removeTestMember(team.orgId, team.users[0].id);
    // The role change applies on the new Admin's next request.
    const admin = team.pages[1];
    await admin.goto(path);
    await expect(
      admin
        .getByRole("region", { name: "Activity", exact: true })
        .getByRole("button", { name: "Close without a result", exact: true }),
    ).toHaveCount(0);
    const release = admin.getByRole("region", { name: "Activity", exact: true });
    await chooseJourneyMore(admin, "Hand over to a new Requester");
    const handover = journeyPopup(admin, "Hand over to a new Requester");
    await handover.getByRole("combobox", { name: "New Requester" }).click();
    await admin.getByRole("option", { name: "Review Developer" }).click();
    await handover.getByLabel("Handover reason").fill("Original owner left the acceptance workspace");
    await handover.getByRole("button", { name: "Hand over" }).click();
    // Wait for the saved handover before the new Requester opens the Request: the stream writes it as a row.
    await expect(streamRow(admin, "handed it over")).toContainText("Review Developer", { timeout: 20_000 });
    await expect(release).toContainText("Original owner left the acceptance workspace");
    const developer = team.pages[2];
    await developer.goto(path);
    await chooseJourneyMore(developer, "Close without a result");
    const closing = journeyPopup(developer, "Close without a result");
    await closing.getByRole("combobox", { name: "Why" }).click();
    await developer.getByRole("option", { name: "Can’t be measured" }).click();
    await closing.getByLabel("Details (optional)").fill("Acceptance: analytics unavailable after transfer");
    await closing.getByRole("button", { name: "Close without a result", exact: true }).click();
    await expect(streamRow(developer, "closed it without a result")).toContainText(
      "Review Developer closed it without a result",
      { timeout: 20_000 },
    );
    await developer.reload();
    await expect(streamRow(developer, "closed it without a result")).toContainText(
      "Review Developer closed it without a result",
    );
  } finally {
    await team.close(testInfo);
  }
});
