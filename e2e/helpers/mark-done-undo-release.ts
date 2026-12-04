import { expect, type Locator, type Page } from "@playwright/test";
import { isItLivePrompt, isItLiveRelease, journeyStep } from "./journey";
import { observeJourneyReads } from "./journey-read-observer";
import {
  doneToast,
  expectPaletteUndo,
  markDone,
  toastRegion,
  undoDriver,
  type Capture,
  type UndoDriver,
  type UndoRecorder,
  type UndoRequest,
} from "./mark-done-undo";
import { undoFromPalette, undoFromToast } from "./mark-done-undo-toast";

/**
 * Escape closes the Record release form. Since #263 a form holding typed text first asks "Discard what you typed?";
 * Discard closes it. (The prompt itself is covered by focus-escape-bottom-panel-escape-asks.spec.ts.)
 */
async function closeReleaseForm(page: Page, form: Locator) {
  const prompt = page.getByRole("dialog", { name: "Discard what you typed?", exact: true });
  await page.keyboard.press("Escape");
  await expect
    .poll(async () => ((await prompt.isVisible()) ? "prompt" : (await form.isVisible()) ? "open" : "closed"))
    .not.toBe("open");
  if (await prompt.isVisible()) {
    await prompt.getByRole("button", { name: "Discard", exact: true }).press("Enter");
    await expect(prompt).toBeHidden();
  }
  await expect(form).toBeHidden();
}
async function prepareReleaseForm(driver: UndoDriver) {
  const { page } = driver;
  await markDone(driver, false);
  await isItLivePrompt(page).getByRole("button", { name: "Yes, record release", exact: true }).press("Enter");
  const form = isItLiveRelease(page);
  const before = form.getByLabel(/^Value before release/);
  await expect(form.getByLabel("Release evidence", { exact: true })).toBeVisible();
  if (await before.count()) await before.fill("62");
  await form
    .getByLabel("Release evidence", { exact: true })
    .fill("174 retained fixture: actual browser release acceptance");
  await form.getByRole("checkbox", { name: "The agreed audience received this work", exact: true }).check();
  const submit = () => form.getByRole("button", { name: "Mark as released", exact: true }).press("Enter");
  return { form, submit };
}
async function failedReleaseForm(driver: UndoDriver, capture: Capture) {
  const { page } = driver;
  const { form, submit } = await prepareReleaseForm(driver);
  await driver.move("release", submit, true);
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(form.getByLabel("Release evidence", { exact: true })).toHaveValue(
    "174 retained fixture: actual browser release acceptance",
  );
  await expect(
    form.getByRole("checkbox", { name: "The agreed audience received this work", exact: true }),
  ).toBeChecked();
  await expect(page.locator('[aria-label^="Messages"]')).not.toContainText("Release recorded");
  await capture("release-failure-preserves-prompt-and-input");
  await closeReleaseForm(page, form);
  await expect(doneToast(page, driver.request).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await undoFromToast(driver, capture);
  await capture("release-failure-restored-undo-saved-in-progress");
}
/** A successful old Release must end only its own Undo after a newer Done opens another prompt. */
export async function verifyReleaseFailureThenNewerPrompt(
  driver: UndoDriver,
  orgId: string,
  newer: UndoRequest,
  recorder: UndoRecorder,
  capture: Capture,
) {
  const { page, request } = driver;
  await failedReleaseForm(driver, capture);
  const { form, submit } = await prepareReleaseForm(driver);
  const release = await driver.begin("release", submit, "hold");
  expect((await release.received()).success).toBe(true); // Receipt and saved-state reconciliation precede newer mutations.
  await capture("old-release-saved-delivery-held", {
    operation: release.operation,
    savedResponseConfirmed: true,
    deliveryStillHeld: true,
  });
  await closeReleaseForm(page, form);
  await doneToast(page, request).hover();
  const second = await undoDriver(page, orgId, newer, recorder, async () => {
    await page.getByRole("link", { name: "All Requests", exact: true }).press("Enter");
    await page.locator(`a[href^="/requests/${newer.id}"]`).first().press("Enter");
  });
  await second.pickUp();
  await markDone(second, false);
  await expect(isItLivePrompt(page)).toContainText(`${newer.code} is Done.`);
  await release.finish();
  await expect(isItLivePrompt(page)).toBeVisible();
  await expect(isItLivePrompt(page)).toContainText(`${newer.code} is Done.`);
  const oldToast = page.locator('[aria-label^="Messages"] li').filter({ hasText: `${request.code} is now Measuring.` });
  await expect(oldToast).toContainText("Release recorded");
  await expect(oldToast.getByRole("button", { name: "Undo", exact: true, includeHidden: true })).toHaveCount(0);
  await capture("old-release-delivered-newer-prompt-preserved", {
    operation: release.operation,
    deliveryComplete: true,
  });
  await isItLivePrompt(page).getByRole("button", { name: "Not yet", exact: true }).press("Enter");
  await expect(isItLivePrompt(page)).toBeHidden();
  await expectPaletteUndo(page, true);
  await undoFromPalette(second);
  await page.mouse.move(0, 0);
}

/** Hold the real Release before dispatch; Escape and Undo remain ordinary UI actions. */
export async function verifyPendingReleaseSkippedUndo(driver: UndoDriver, capture: Capture) {
  const { page, request } = driver;
  const { form, submit } = await prepareReleaseForm(driver);
  const release = await driver.begin("release", submit, "hold-abort");
  await release.intercepted();
  await closeReleaseForm(page, form);
  await expect(doneToast(page, request).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await driver.skippedUndo(
    () => doneToast(page, request).getByRole("button", { name: "Undo", exact: true }).press("Enter"),
    () => release.finish(),
  );
  await expect(toastRegion(page).getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await expectPaletteUndo(page, false);
  await expect(
    page
      .getByRole("region", { name: "Journey", exact: true })
      .getByRole("button", { name: "Record release", exact: true }),
  ).toBeVisible();
  await capture("failed-earlier-release-skips-undo-with-terminal-feedback");
}

/** Real saved-status regression: no reload, unchanged agreement revision, passive read evidence. */
export async function verifySavedStatusSkippedUndo(driver: UndoDriver, orgId: string, capture: Capture) {
  const { page } = driver;
  await expect(journeyStep(page, "Open", "current step")).toBeVisible();
  const observer = await observeJourneyReads(page, orgId, driver.request.id);
  const phases: { name: string; at: string; readCount: number }[] = [];
  const phase = (name: string) => phases.push({ name, at: new Date().toISOString(), readCount: observer.count() });
  try {
    phase("before-pickup");
    await driver.pickUp();
    await expect(journeyStep(page, "In progress", "current step")).toBeVisible();
    phase("saved-pickup-visible");
    // #278: the Journey shows the live step before its read; the read follows once the pickup has answered.
    await expect.poll(() => observer.count(), { timeout: 20_000 }).toBeGreaterThan(0);
    const beforeDone = observer.count();
    await verifyPendingReleaseSkippedUndo(driver, capture);
    await expect(journeyStep(page, "Done", "current step")).toBeVisible();
    phase("saved-done-visible-after-skipped-undo");
    await expect.poll(() => observer.count(), { timeout: 20_000 }).toBeGreaterThan(beforeDone);
    // No extra read is required for the unchanged-status refresh after skipped Undo.
  } finally {
    observer.stop();
    await capture("saved-status-journey-read-receipt", { ...observer.snapshot(), phases });
  }
}
