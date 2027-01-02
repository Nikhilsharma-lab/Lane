import { expect, test } from "./helpers/test";
import { createReviewTeam, createRequestThroughIntake, addReviewerThroughUI } from "./helpers/reviewers";
import { chooseMoreAction } from "./helpers/more-actions";
import { moreActionNames } from "./helpers/more-actions";
import { streamRow } from "./helpers/journey";

test("a reviewer added while creating raises a concern; pickup confirms, then goes ahead; the answer reads in the Activity stream after; an unwanted Request is deleted before pickup", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(600_000);
  const team = await createReviewTeam(browser, page);
  try {
    for (const width of [1440, 390])
      for (const colorScheme of ["light", "dark"] as const) {
        for (const participant of team.pages) {
          await participant.setViewportSize({ width, height: 900 });
          await participant.emulateMedia({ colorScheme });
        }
        // #78: the developer is asked while the Request is created; the designer from detail.
        const request = await createRequestThroughIntake(team, `${width} ${colorScheme}: checkout recovery`, {
          reviewers: ["Review Developer"],
        });
        const path = `/requests/${request.id}`;
        const created = page.getByRole("region", { name: "Reviewers", exact: true });
        await expect(created.getByRole("listitem").filter({ hasText: "Review Developer" })).toContainText("Waiting");
        await addReviewerThroughUI(team, "Review Designer");

        // A concern needs a reason; the designer says it looks good.
        const developer = team.pages[2];
        await developer.goto(path);
        const developerPanel = developer.getByRole("region", { name: "Reviewers", exact: true });
        // #279: Raise a concern opens in the Journey popup; the answer shows at once, labelled, and the button becomes Change answer.
        await developerPanel.getByRole("button", { name: "Raise a concern" }).click();
        const concern = developer.getByRole("dialog", { name: "Raise a concern", exact: true });
        await concern.getByLabel("What concerns you?").fill("Recovery API is unavailable");
        await concern.getByRole("button", { name: "Raise concern", exact: true }).click();
        await expect(concern).toHaveCount(0);
        await expect(developerPanel).toContainText("Concern: Recovery API is unavailable");
        await expect(developerPanel.getByRole("button", { name: "Change answer", exact: true })).toBeFocused();
        const designer = team.pages[1];
        await designer.goto(path);
        const designerPanel = designer.getByRole("region", { name: "Reviewers", exact: true });
        await designerPanel.getByRole("button", { name: "Looks good", exact: true }).click();
        await expect(designerPanel.getByRole("listitem").filter({ hasText: "Review Designer" })).toContainText(
          "Looks good",
        );

        // Reviews never block pickup: the picker sees the open concern first, then picks up anyway.
        await page.goto(path);
        const pickUp = page.getByRole("button", { name: "Pick up", exact: true });
        await pickUp.click();
        const confirmation = page.getByRole("dialog", { name: "Pick up anyway?" });
        await expect(confirmation).toContainText("Review Developer raised a concern");
        await expect(confirmation).toContainText("Recovery API is unavailable");
        // B4, B31: it opens on Cancel, and Escape and Cancel each hand focus back to Pick up.
        const cancel = confirmation.getByRole("button", { name: "Cancel", exact: true });
        await expect(cancel).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(confirmation).toHaveCount(0);
        await expect(pickUp).toBeFocused();
        await pickUp.click();
        await expect(cancel).toBeFocused();
        await cancel.click();
        await expect(confirmation).toHaveCount(0);
        await expect(pickUp).toBeFocused();
        await pickUp.click();
        await confirmation.getByRole("button", { name: "Pick up anyway", exact: true }).click();
        await expect(confirmation).toHaveCount(0);
        // Wait for the saved pickup before reloading, or the reload can cancel it.
        await expect(
          page
            .locator('[data-slot="request-lifecycle-actions"]:visible')
            .getByRole("button", { name: "Mark Done", exact: true }),
        ).toBeEnabled({ timeout: 20_000 });
        // Afterwards the Reviewers section goes, and each answer is a row of the Activity stream (#721).
        await page.reload();
        await expect(streamRow(page, "raised a concern")).toContainText("Recovery API is unavailable", {
          timeout: 30_000,
        });
        await expect(page.getByRole("region", { name: "Reviewers", exact: true })).toHaveCount(0);
        expect(await moreActionNames(page)).not.toContain("Delete Request");

        // An unwanted Request is deleted before pickup, for good.
        const unwanted = await createRequestThroughIntake(team, `${width} ${colorScheme}: not needed`);
        await page.goto(`/requests/${unwanted.id}`);
        // #718: Delete Request is in the bar's More actions at every width.
        await chooseMoreAction(page, "Delete Request");
        // The confirming button is the dialog's own; its place in the page differs on a phone.
        await page
          .getByRole("dialog", { name: "Delete this Request?", exact: true })
          .getByRole("button", { name: "Delete Request", exact: true })
          .click();
        await page.waitForURL((url) => url.pathname === "/");
        await page.goto(`/requests/${unwanted.id}`);
        await expect(page.getByText(/can’t be opened|unavailable/i).first()).toBeVisible();

        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.goto(path);
        await testInfo.attach(`${width}-${colorScheme}`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });
      }
  } finally {
    await team.close(testInfo);
  }
});
