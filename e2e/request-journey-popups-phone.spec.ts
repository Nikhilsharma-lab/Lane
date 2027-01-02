import { expect, test, type Request } from "./helpers/test";
import { isItLivePrompt, isItLiveRelease, activitySection } from "./helpers/journey";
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

test.describe("#277 Journey popups and the one release form", () => {
  test("on a 390px phone the popups are the bottom panel, and Is it live? opens the same release form with the Marked Done toast out of its way (B14, C2-12)", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await withWorkspace(page, "journey-phone", async (user) => {
      const id = await seedRequest(user.id, "Journey popups: phone", { status: "open" });
      await openRequest(page, id);
      const lifecycle = page.locator('[data-slot="request-lifecycle-actions"]:visible');
      const messages = page.getByRole("region", { name: /^Messages/ });
      await lifecycle.getByRole("button", { name: "Pick up", exact: true }).click();
      // Mark Done shows at once and is pressable once the pickup is saved (#280).
      await expect(lifecycle.getByRole("button", { name: "Mark Done", exact: true })).toBeEnabled({ timeout: 20_000 });
      await lifecycle.getByRole("button", { name: "Mark Done", exact: true }).click();

      // C2-12: while Is it live? is open, the Marked Done toast steps aside instead of covering it.
      const live = isItLivePrompt(page);
      await expect(live).toBeVisible({ timeout: 20_000 });
      await expect(messages.getByText("Marked Done", { exact: true })).toBeHidden();
      await expect(live.getByText(WARNING, { exact: true })).toBeVisible();
      const phone = await box(live);
      expect(phone.left <= 1 && phone.right >= phone.width - 1 && phone.bottom >= phone.height - 1).toBe(true);

      // B14: "Yes, record release" opens the one release form, with the Journey's defaults and button order.
      await live.getByRole("button", { name: "Yes, record release", exact: true }).click();
      const prompted = isItLiveRelease(page);
      await expect(prompted.getByLabel("Value before release (%)", { exact: true })).toHaveValue("62", {
        timeout: 20_000,
      });
      await expect(prompted.getByRole("button", { name: "Release date", exact: true })).toContainText(
        shownDay(new Date()),
      );
      await expect(prompted.getByRole("button").last()).toHaveText("Mark as released");
      await expect(messages.getByText("Marked Done", { exact: true })).toBeHidden();
      await prompted.getByRole("button", { name: "Not yet", exact: true }).click();
      await expect(prompted).toHaveCount(0);
      // Not yet brings the toast back with its Undo.
      await expect(messages.getByText("Marked Done", { exact: true })).toBeVisible();
      await expect(messages.getByRole("button", { name: "Undo", exact: true })).toBeVisible();

      // The step's Record release (after the stream, #721) is the bottom panel, and the calendar fits the phone.
      const record = activitySection(page).getByRole("button", { name: "Record release", exact: true });
      await record.click();
      const release = popup(page, "Record release");
      await expect(release.getByLabel("Value before release (%)", { exact: true })).toBeFocused({ timeout: 20_000 });
      await expect
        .poll(async () => {
          const panel = await box(release);
          return panel.left <= 1 && panel.right >= panel.width - 1 && panel.bottom >= panel.height - 1;
        })
        .toBe(true);
      const { calendar, earliest, latest } = await pickerBounds(page, release);
      // Picked up just now: today is both the earliest and the latest day.
      expect(earliest).toBe(dayIn(new Date()));
      expect(latest).toBe(dayIn(new Date()));
      const shown = await box(calendar);
      expect(shown.left).toBeGreaterThanOrEqual(0);
      expect(shown.right).toBeLessThanOrEqual(shown.width);
      await page.keyboard.press("Escape");
      await expect(calendar).toHaveCount(0);

      // Coming back to the tab while the panel is open reads nothing, so nothing typed moves (the Journey reads on return).
      const evidence = release.getByLabel("Release evidence", { exact: true });
      await evidence.fill("Phone rollout log");
      let reads = 0;
      const countRead = (request: Request) => {
        if (request.method() === "POST" && request.headers()["next-action"] && request.postData()?.includes(id))
          reads++;
      };
      page.on("request", countRead);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.waitForTimeout(500);
      page.off("request", countRead);
      expect(reads).toBe(0);
      await expect(evidence).toHaveValue("Phone rollout log");
      await expect(evidence).toBeFocused();

      // Escape with typed text asks here too; Discard closes the panel and focus goes back to the action.
      await blurToPage(page);
      await page.keyboard.press("Escape");
      await expect(discardPrompt(page).getByRole("button", { name: "Keep editing", exact: true })).toBeFocused();
      await discardPrompt(page).getByRole("button", { name: "Discard", exact: true }).click();
      await expect(release).toHaveCount(0);
      await expect(record).toBeFocused();

      // A choice picked from a menu inside the panel keeps the panel open, and a return to the tab reads nothing.
      const closeWithout = activitySection(page).getByRole("button", { name: /^Close without a result/ });
      await closeWithout.click();
      const close = popup(page, "Close without a result");
      await close.getByRole("combobox", { name: "Why" }).click();
      await page.getByRole("option").first().click();
      await page.waitForTimeout(500);
      await expect(close).toBeVisible();
      const details = close.getByLabel(/^(Reason|Details \(optional\))$/);
      await details.fill("Rolled back after payment errors");
      await details.focus();
      page.on("request", countRead);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.waitForTimeout(500);
      page.off("request", countRead);
      expect(reads).toBe(0);
      await expect(details).toHaveValue("Rolled back after payment errors");
      await expect(details).toBeFocused();
      await close.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(close).toHaveCount(0);
      await expect(closeWithout).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  });
});
