import { expect, test, type Locator } from "./helpers/test";
import { activitySection, chooseJourneyMore, streamRow } from "./helpers/journey";
import {
  blurToPage,
  box,
  dayIn,
  discardPrompt,
  openRequest,
  pickerBounds,
  popup,
  seedRequest,
  shownDay,
  WARNING,
  withWorkspace,
  ZONE,
} from "./request-journey-popups-fixtures";

// #277 (Build 6.1, spec #256 "Journey (timeline view)" and "Release form"): every Journey action opens in one popup on
// Lane's adaptive popup (centred on desktop, the bottom panel on a phone). Focus moves in and back, Escape asks before
// dropping typed text (B2, B3, C2-1), the Done step and "Is it live?" open the one release form with the same defaults
// (B14, B15), its date picker starts at the pickup day in the viewer's zone (C2-10), and the Marked Done toast steps
// aside while "Is it live?" is open (C2-12).

test.use({ timezoneId: ZONE });

const focusedInside = (dialog: Locator) =>
  dialog.evaluate(
    (element) =>
      element.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") !== "Close dialog",
  );

test.describe("#277 Journey popups and the one release form", () => {
  test("each Journey action opens its popup: focus moves in and back, Escape asks first, and the release picker starts at the pickup day (B2, B3, B14, B15, C2-1, C2-10)", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await withWorkspace(page, "journey-popups", async (user) => {
      // Picked up three days ago at 20:00 UTC: 01:30 the next day in India, so the earliest day here is the day after
      // the UTC pickup day.
      const now = new Date();
      const pickedUp = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3, 20));
      const id = await seedRequest(user.id, "Journey popups: release form", {
        status: "done",
        pickedUpAt: pickedUp.toISOString(),
        doneAt: new Date(Date.now() - 3_600_000).toISOString(),
      });
      await openRequest(page, id);
      const steps = activitySection(page);
      const record = steps.getByRole("button", { name: "Record release", exact: true });

      // B3: opening moves focus into the popup, on its first field, filled with the goal's current value (B15).
      await record.click();
      const release = popup(page, "Record release");
      await expect(release).toBeVisible();
      const valueBefore = release.getByLabel("Value before release (%)", { exact: true });
      await expect(valueBefore).toBeFocused({ timeout: 20_000 });
      await expect(valueBefore).toHaveValue("62");
      // B14: the release date starts as today, the warning reads as #241 says, and the form's own button comes last.
      await expect(release.getByRole("button", { name: "Release date", exact: true })).toContainText(shownDay(now));
      await expect(release.getByText(WARNING, { exact: true })).toBeVisible();
      await expect(release.getByRole("button").last()).toHaveText("Mark as released");
      await expect(release.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
      // Centred on desktop.
      const centred = await box(release);
      expect(Math.abs((centred.left + centred.right) / 2 - centred.width / 2)).toBeLessThan(2);

      // C2-10: the picker's earliest day is the pickup day in the viewer's zone, its latest today. Escape closes only it.
      const { calendar, earliest, latest } = await pickerBounds(page, release);
      expect(earliest).toBe(dayIn(pickedUp));
      expect(latest).toBe(dayIn(now));
      const before = calendar.locator(
        `[data-present] [data-date="${dayIn(new Date(pickedUp.getTime() - 86_400_000))}"]`,
      );
      if (await before.count()) await expect(before).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(calendar).toHaveCount(0);
      await expect(release).toBeVisible();
      await expect(discardPrompt(page)).toHaveCount(0);

      // B2 and C2-1: Escape with typed text asks first, and nothing is lost.
      const evidence = release.getByLabel("Release evidence", { exact: true });
      await evidence.fill("Rollout log: every shopper has the new checkout");
      await blurToPage(page);
      await page.keyboard.press("Escape");
      const prompt = discardPrompt(page);
      await expect(prompt.getByRole("button", { name: "Keep editing", exact: true })).toBeFocused();
      // Escape on the prompt backs out of it: back to the form, nothing lost.
      await page.keyboard.press("Escape");
      await expect(prompt).toHaveCount(0);
      await expect(release).toBeVisible();
      await expect(evidence).toHaveValue("Rollout log: every shopper has the new checkout");
      await expect(page).toHaveURL(new RegExp(`/requests/${id}$`));
      await evidence.focus();
      await page.keyboard.press("Escape");
      await prompt.getByRole("button", { name: "Discard", exact: true }).click();
      await expect(release).toHaveCount(0);
      await expect(record).toBeFocused();

      // Cancel is a deliberate discard: it never asks, and focus goes back to the action.
      await record.click();
      await release.getByLabel("Release evidence", { exact: true }).fill("Dropped on purpose");
      await release.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(release).toHaveCount(0);
      await expect(prompt).toHaveCount(0);
      await expect(record).toBeFocused();

      // Recording the release closes the popup; focus goes to the Activity heading, the stream now holding the release.
      await record.click();
      await release
        .getByLabel("Release evidence", { exact: true })
        .fill("Rollout log: every shopper has the new checkout");
      await release.getByRole("checkbox", { name: "The agreed audience received this work" }).check();
      await release.getByRole("button", { name: "Mark as released", exact: true }).click();
      await expect(release).toHaveCount(0, { timeout: 20_000 });
      await expect(streamRow(page, "Release recorded")).toContainText(
        "Evidence: Rollout log: every shopper has the new checkout",
        { timeout: 20_000 },
      );
      await expect(steps.getByRole("heading", { name: "Activity", exact: true })).toBeFocused();

      // Measuring's other actions sit behind More (#278). Correct release starts from the saved facts.
      const more = steps.getByRole("button", { name: "More", exact: true });
      await chooseJourneyMore(page, "Correct release");
      const correction = popup(page, "Correct release");
      await expect(correction.getByLabel("Release evidence", { exact: true })).toHaveValue(
        "Rollout log: every shopper has the new checkout",
      );
      await expect(correction.getByLabel("Value before release (%)", { exact: true })).toHaveValue("62");
      await expect(correction.getByRole("button", { name: "Release date", exact: true })).toContainText(shownDay(now));
      await expect(correction.getByText(WARNING, { exact: true })).toHaveCount(0);
      await expect(correction.getByRole("button").last()).toHaveText("Save correction");
      await correction.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(correction).toHaveCount(0);
      await expect(more).toBeFocused();

      // #563: Create follow-up Request is Measuring's own button; Cancel hands focus back to it.
      const followUp = steps.getByRole("button", { name: "Create follow-up Request", exact: true });
      await followUp.click();
      const following = popup(page, "Create follow-up Request");
      await expect.poll(() => focusedInside(following)).toBe(true);
      await expect(following.getByRole("button").last()).toHaveText("Create follow-up Request");
      await following.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(following).toHaveCount(0);
      await expect(followUp).toBeFocused();

      // Every other Measuring action: its own popup, focus in, its own button last, focus back to More on Cancel.
      for (const [title, button] of [
        ["Void incorrect release", "Confirm void"],
        ["Close without a result", "Close without a result"],
      ] as const) {
        await chooseJourneyMore(page, title);
        const dialog = popup(page, title);
        await expect(dialog).toBeVisible();
        await expect.poll(() => focusedInside(dialog)).toBe(true);
        await expect(dialog.getByRole("button").last()).toHaveText(button);
        await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(more).toBeFocused();
      }

      // Closing without a result, then Add correction on the Closed step: the same popup.
      await chooseJourneyMore(page, "Close without a result");
      const close = popup(page, "Close without a result");
      await close.getByRole("combobox", { name: "Why" }).click();
      await page.getByRole("option").first().click();
      await expect(page.getByRole("listbox")).toHaveCount(0);
      await close.getByLabel(/^(Reason|Details \(optional\))$/).fill("Measured on the wrong cohort; starting over.");
      await close.getByRole("button", { name: "Close without a result", exact: true }).click();
      await expect(close).toHaveCount(0, { timeout: 20_000 });
      const addCorrection = steps.getByRole("button", { name: "Add correction", exact: true });
      await expect(addCorrection).toBeVisible({ timeout: 20_000 });
      await addCorrection.click();
      const corrections = popup(page, "Add correction");
      await expect.poll(() => focusedInside(corrections)).toBe(true);
      await expect(corrections.getByRole("button").last()).toHaveText("Save correction");
      await corrections.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(corrections).toHaveCount(0);
      await expect(addCorrection).toBeFocused();
    });
  });
});
