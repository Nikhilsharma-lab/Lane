import { expect, test } from "./helpers/test";
import { nextActionResponse } from "./helpers/action-response";
import { createReviewTeam, createRequestThroughIntake } from "./helpers/reviewers";
import { removeTestMember, setTestMemberRole } from "./helpers/workspaces";
import {
  activitySection,
  answerIsItLive,
  chooseJourneyMore,
  expectStage,
  journeyPopup,
  recordReleaseInPrompt,
  streamRow,
} from "./helpers/journey";
import {
  dispatchWindowReturn,
  expectOpenFormSurvivesReturn,
  holdNextJourneyRead,
  observeJourneyReads,
  saveReleaseCorrection,
} from "./helpers/journey-refresh";

// Hosted acceptance gate: requires verified backup and staging migrations 0028–0034 (#127 adds 0034).
// These fixtures are retained with receipts by createReviewTeam, never silently erased.
// #127: the release is recorded from "Is it live?" right after Mark Done, with the shortest agreed window (7 days;
// new Requests take a measurement plan, which offers 7/14/30/90). Recorded today, the result is due in 7 days: outside
// the 3-day due-soon range, so the list row carries no due tag. Due-soon/overdue tags are proven with a controlled
// clock in request-journey.test.ts and release-actions-recording.test.ts.
test("Is it live? records the release; the stream, due tag, correction and handover survive reloads", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(600_000);
  const team = await createReviewTeam(browser, page);
  let lastPath = "";
  try {
    for (const width of [1440, 390])
      for (const colorScheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        const request = await createRequestThroughIntake(team, `${width} ${colorScheme}: release acceptance`, {
          windowDays: 7,
        });
        lastPath = `/requests/${request.id}`;
        const release = activitySection(page);
        await expect(streamRow(page, "requested this")).toContainText("Review PM requested this");
        await page.getByRole("button", { name: "Pick up", exact: true }).click();
        // Wait for the saved pickup before reloading, or the reload can cancel it.
        await expect(
          page
            .locator('[data-slot="request-lifecycle-actions"]:visible')
            .getByRole("button", { name: "Mark Done", exact: true }),
        ).toBeEnabled({ timeout: 20_000 });
        await page.reload();
        await expectStage(page.getByRole("main"), "In progress");
        await expect(release).not.toContainText("Mark Done when the work is finished.");
        // Exposure cannot predate the agreement made moments ago, so this run records today and checks the live
        // countdown. Due/overdue boundaries are proven with a controlled clock in release-actions-recording.test.ts.
        await page
          .locator('[data-slot="request-lifecycle-actions"]:visible')
          .getByRole("button", { name: "Mark Done", exact: true })
          .click();
        await answerIsItLive(page, "yes");
        await recordReleaseInPrompt(page, "Staging acceptance: agreed audience exposure log");
        // A recorded release ends Undo Done: its Marked Done toast became "Release recorded", with no Undo.
        await expect(
          page.getByRole("region", { name: /^Messages/ }).getByRole("button", { name: "Undo", exact: true }),
        ).toHaveCount(0);
        await page.reload();
        await expect(streamRow(page, "marked it Done")).toBeVisible({ timeout: 30_000 });
        await expect(streamRow(page, "Release recorded")).toContainText("Audience: ");
        // The meta line is the one place that counts down (#719, #721).
        await expect(page.getByRole("main").locator("[data-detail-meta-line]")).toContainText("due in 7 days");
        await expect(release).not.toContainText("Due in 7 days");
        // The countdown is not in the side panel, which has no Status since spec #715 (#720).
        await expect(page.locator("[data-detail-panel]")).not.toContainText("Due in");
        // Seven days out is not due soon: the row reads Measuring, carries no due tag and is not under Due soon or overdue.
        await page.goto("/?status=measuring");
        const row = page.locator(`[role=row][data-request-id="${request.id}"]`);
        await expect(row).toHaveAttribute("aria-label", /Measuring,/);
        await expect(row.locator("[data-due]")).toHaveCount(0);
        await page.goto("/?status=due");
        await expect(page.locator(`[role=row][data-request-id="${request.id}"]`)).toHaveCount(0);
        const reads = await observeJourneyReads(page, request.id, team.orgId);
        await reads.focusRefresh();
        await chooseJourneyMore(page, "Correct release");
        // #277: the correction opens in its Journey popup.
        const correction = journeyPopup(page, "Correct release");
        await correction
          .getByLabel("Release evidence", { exact: true })
          .fill("Staging acceptance: corrected exposure log link");
        await correction.getByLabel("Correction reason").fill("Acceptance fixture: evidence pointed at the wrong log");
        await expectOpenFormSurvivesReturn(
          page,
          reads,
          correction.getByLabel("Release evidence", { exact: true }),
          "Staging acceptance: corrected exposure log link",
        );
        await expect(correction.getByLabel("Correction reason")).toHaveValue(
          "Acceptance fixture: evidence pointed at the wrong log",
        );
        await correction.getByRole("checkbox", { name: "The agreed audience received this work" }).check();
        await correction.getByRole("button", { name: "Save correction" }).press("Enter");
        // Wait for the saved correction before reloading; reloading earlier can cancel the save.
        await expect(
          release.getByText("Evidence: Staging acceptance: corrected exposure log link", { exact: true }),
        ).toBeVisible({ timeout: 20_000 });
        await expect(correction).toHaveCount(0);
        await expect(release.getByRole("heading", { name: "Activity", exact: true })).toBeFocused();
        reads.stop();
        await page.reload();
        await expect(
          release.getByText("Evidence: Staging acceptance: corrected exposure log link", { exact: true }),
        ).toBeVisible();
        await expect(streamRow(page, "Release corrected")).toContainText(
          "Acceptance fixture: evidence pointed at the wrong log",
        );
        // #281 (B33): Priority never vanishes; once the work is picked up it reads as text.
        await expect(page.locator("[data-detail-priority]:visible").getByRole("combobox")).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await testInfo.attach(`release-${width}-${colorScheme}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });
      }
    await setTestMemberRole(team.orgId, team.users[1].id, "admin");
    await removeTestMember(team.orgId, team.users[0].id);
    // The role change applies on the new Admin's next request.
    const admin = team.pages[1];
    await admin.goto(lastPath);
    const panel = admin.getByRole("region", { name: "Activity", exact: true });
    await chooseJourneyMore(admin, "Hand over to a new Requester");
    const handover = journeyPopup(admin, "Hand over to a new Requester");
    await handover.getByRole("combobox", { name: "New Requester" }).click();
    await admin.getByRole("option", { name: "Review Developer" }).click();
    await handover.getByLabel("Handover reason").fill("Original owner left the acceptance workspace");
    await handover.getByRole("button", { name: "Hand over" }).click();
    // The handover is a row of the stream, with its reason (#721); the side panel's card names the new Requester (#720).
    await expect(streamRow(admin, "Handed over")).toContainText("Review Developer", { timeout: 20_000 });
    await admin.reload();
    await expect(streamRow(admin, "Handed over")).toContainText("Review Developer");
    await expect(panel).toContainText("Original owner left the acceptance workspace");
  } finally {
    await team.close(testInfo);
  }
});

test("Activity rejects a read begun before editing and refreshes at the viewer's midnight or the server's, whichever comes first", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(360_000);
  const team = await createReviewTeam(browser, page);
  const writer = await page.context().newPage();
  try {
    const request = await createRequestThroughIntake(team, "Journey refresh ordering acceptance", { windowDays: 7 });
    await page.getByRole("button", { name: "Pick up", exact: true }).click();
    await expect(
      page
        .locator('[data-slot="request-lifecycle-actions"]:visible')
        .getByRole("button", { name: "Mark Done", exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true })
      .click();
    await answerIsItLive(page, "yes");
    await recordReleaseInPrompt(page, "Acceptance: original exposure evidence");
    let reads = await observeJourneyReads(page, request.id, team.orgId);
    const panel = activitySection(page);
    // #277: the correction opens in its Journey popup.
    const correction = journeyPopup(page, "Correct release");
    const evidence = correction.getByLabel("Release evidence", { exact: true });
    await reads.focusRefresh();
    await chooseJourneyMore(page, "Correct release");
    // Keep this tab editing while another tab commits a distinguishable real fact.
    await dispatchWindowReturn(page);
    await writer.goto(`/requests/${request.id}`);
    await saveReleaseCorrection(writer, "Acceptance: evidence saved in the other tab");
    const held = await holdNextJourneyRead(page, reads);
    try {
      // Cancelling flushes the deferred window-return read. Its response is
      // already from the server before the next form opens, but not delivered.
      await correction.getByRole("button", { name: "Cancel", exact: true }).click();
      expect(await held.received()).toContain("Acceptance: evidence saved in the other tab");
      await chooseJourneyMore(page, "Correct release");
      await evidence.fill("Acceptance: still editing this draft");
      await evidence.focus();
      await held.deliver();
      await expect(evidence).toHaveValue("Acceptance: still editing this draft");
      await expect(evidence).toBeFocused();
      // The popup is modal, so the Journey behind it is hidden from the accessibility tree; read it by its id.
      const behind = page.locator("#activity");
      await expect(behind.getByText("Evidence: Acceptance: original exposure evidence", { exact: true })).toBeVisible();
      await expect(
        behind.getByText("Evidence: Acceptance: evidence saved in the other tab", { exact: true }),
      ).toHaveCount(0);
      await expect(behind.locator("[role=alert]")).toHaveCount(0);
      await correction.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(
        panel.getByText("Evidence: Acceptance: evidence saved in the other tab", { exact: true }),
      ).toBeVisible();
    } finally {
      await held.stop();
    }
    reads.stop();
    await writer.close();

    // Control elapsed browser timers, while Date stays at the real current time.
    // This tests the scheduled callback, not a changed server day.
    // The server-clock tests own Due-in-7 -> Due-in-6 and the Close date gate.
    const fixedTime = Date.now();
    await page.clock.install({ time: fixedTime });
    await page.clock.setFixedTime(fixedTime);
    reads = await observeJourneyReads(page, request.id, team.orgId);
    // The server's UTC day (the release date picker is now in the viewer's day, #277).
    const serverDay = new Date(fixedTime).toISOString().slice(0, 10);
    // #278: the Journey's day turns at the viewer's own midnight; the server's day, which opens Close Request, at UTC's.
    const localMidnight = await page.evaluate((now) => {
      const day = new Date(now);
      day.setHours(24, 0, 0, 0);
      return day.getTime();
    }, fixedTime);
    const untilMidnight = Math.min(localMidnight, Date.parse(`${serverDay}T00:00:00Z`) + 86_400_000) - fixedTime;
    expect(untilMidnight).toBeGreaterThan(0);
    const midnight = await holdNextJourneyRead(page, reads);
    try {
      const before = reads.count();
      await page.clock.fastForward(untilMidnight + 1000);
      const body = await midnight.received();
      expect(body).toContain(`"today":"${serverDay}"`);
      expect(reads.count()).toBe(before + 1);
      await page.clock.setSystemTime(Date.now());
      await midnight.deliver();
      await expect(page.getByRole("main").locator("[data-detail-meta-line]")).toContainText("due in 7 days");
      // Before its day Close Request isn't offered, not even greyed (#721).
      await expect(panel.getByRole("button", { name: "Close Request", exact: true })).toHaveCount(0);
      await expect(panel.getByRole("alert")).toHaveCount(0);
      await page.clock.fastForward(5000);
      await page.waitForTimeout(300);
      expect(reads.count()).toBe(before + 1); // The same server day must not start polling.
    } finally {
      await midnight.stop();
    }
    reads.stop();

    // Reload installs the next one-shot date watcher; an open form defers it.
    const editingTime = Date.now();
    await page.clock.setFixedTime(editingTime);
    reads = await observeJourneyReads(page, request.id, team.orgId);
    await chooseJourneyMore(page, "Correct release");
    const editingDay = new Date(editingTime).toISOString().slice(0, 10);
    await evidence.fill("Acceptance: preserve this draft across the date timer");
    await evidence.focus();
    const before = reads.count();
    await page.clock.fastForward(Date.parse(`${editingDay}T00:00:00Z`) + 86_400_000 - editingTime + 1000);
    await page.waitForTimeout(300);
    expect(reads.count()).toBe(before);
    await expect(evidence).toHaveValue("Acceptance: preserve this draft across the date timer");
    await expect(evidence).toBeFocused();
    await page.clock.setSystemTime(Date.now());
    const afterCancel = await nextActionResponse(page, reads.matches);
    await correction.getByRole("button", { name: "Cancel", exact: true }).click();
    expect((await afterCancel.delivered()).ok).toBe(true);
    // The installed clock holds the popup's exit animation, so the modal popup still hides the Journey from the
    // accessibility tree; read it by its id.
    await expect(
      page.locator("#activity").getByText("Evidence: Acceptance: evidence saved in the other tab", { exact: true }),
    ).toBeVisible();
    await page.waitForTimeout(300);
    expect(reads.count()).toBe(before + 1);
    reads.stop();
  } finally {
    await writer.close();
    await team.close(testInfo);
  }
});
