import { expect, type Page } from "@playwright/test";
import { commandPalette, paletteOption, runPaletteCommand } from "./command-palette";
import { isItLivePrompt } from "./journey";
import { doneToast, toastRegion } from "./mark-done-undo";
import { beginCoordinatedChange, type CoordinationRecorder } from "./move-coordination-transport";
import {
  bar,
  bulkToast,
  confirmation,
  pauseStack,
  row,
  selectMoveRows,
  setCurrentValue,
  sidebar,
  type MoveCapture,
  type MoveFixtures,
} from "./request-move-coordination";

async function palettePointer(page: Page, present: boolean) {
  await page.locator("#lane-main").focus();
  await page.keyboard.press("Control+k");
  await expect(commandPalette(page)).toBeVisible();
  await expect(paletteOption(page, "Undo Mark Done")).toHaveCount(present ? 1 : 0);
  await page.keyboard.press("Escape");
  await expect(commandPalette(page)).toBeHidden();
  if (present) await pauseStack(page);
}

/** The second owned context makes B stale through the real UI, producing a genuine partial batch response. */
export async function verifyPartialPickup(
  page: Page,
  second: Page,
  orgId: string,
  fixture: MoveFixtures,
  recorder: CoordinationRecorder,
  capture: MoveCapture,
) {
  await page.goto("/");
  await selectMoveRows(page, [fixture.a, fixture.b, fixture.c]);
  await second.goto(`/requests/${fixture.b.id}`);
  const single = await beginCoordinatedChange(second, orgId, "pickup", [fixture.b.id], recorder, async () => {
    await runPaletteCommand(second, "Pick up", undefined, "Control+k");
    await expect(confirmation(second)).toBeVisible();
    await confirmation(second).getByRole("button", { name: "Pick up anyway", exact: true }).press("Enter");
  });
  await single.finish();
  await expect(
    second
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeVisible();
  const batch = await beginCoordinatedChange(
    page,
    orgId,
    "bulk-pickup",
    [fixture.a.id, fixture.b.id],
    recorder,
    async () => {
      await bar(page).getByRole("button", { name: "Pick up", exact: true }).press("Enter");
      await expect(confirmation(page)).toBeVisible();
      await confirmation(page).getByRole("button", { name: "Pick up anyway", exact: true }).press("Enter");
    },
  );
  const [result] = await batch.received();
  await batch.finish();
  expect(result.moved).toEqual([fixture.a.id]);
  expect(result.failed).toEqual([expect.objectContaining({ id: fixture.b.id })]);
  await expect(bar(page)).toContainText("2 selected");
  await expect(row(page, fixture.b)).toHaveAttribute("aria-selected", "true");
  await expect(row(page, fixture.c)).toHaveAttribute("aria-selected", "true");
  await expect(bar(page).getByRole("alert")).toContainText("no longer Open");
  await expect(bar(page).getByRole("alert")).toContainText("current value");
  await expect(row(page, fixture.a)).toHaveAttribute("aria-selected", "false");
  await capture("real-partial-pickup-retains-failed-and-unready", {
    requests: { a: fixture.a.id, b: fixture.b.id, c: fixture.c.id },
    batchCalls: batch.count(),
    result,
  });
}

/** Retained-fixture continuation after B's confirmed Pickup; no duplicate B write.
 * Mixed readiness remains separately evidenced by the preceding cancellation cases.
 */
export async function verifyPartialPickupAfterConfirmedB(
  page: Page,
  second: Page,
  orgId: string,
  fixture: MoveFixtures,
  recorder: CoordinationRecorder,
  capture: MoveCapture,
) {
  await page.goto(`/requests/${fixture.c.id}`);
  await setCurrentValue(page, orgId, fixture.c, recorder, "62");
  await page.goto("/");
  await selectMoveRows(page, [fixture.a, fixture.c]);
  await second.goto(`/requests/${fixture.c.id}`);
  const single = await beginCoordinatedChange(second, orgId, "pickup", [fixture.c.id], recorder, () =>
    second.getByRole("button", { name: "Pick up", exact: true }).press("Enter"),
  );
  await single.finish();
  await expect(
    second
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeVisible();
  const batch = await beginCoordinatedChange(page, orgId, "bulk-pickup", [fixture.a.id, fixture.c.id], recorder, () =>
    bar(page).getByRole("button", { name: "Pick up", exact: true }).press("Enter"),
  );
  const [result] = await batch.received();
  await batch.finish();
  expect(result.moved).toEqual([fixture.a.id]);
  expect(result.failed).toEqual([expect.objectContaining({ id: fixture.c.id })]);
  await expect(bar(page)).toContainText("1 selected");
  await expect(row(page, fixture.c)).toHaveAttribute("aria-selected", "true");
  await expect(row(page, fixture.a)).toHaveAttribute("aria-selected", "false");
  await expect(bar(page).getByRole("alert")).toContainText("no longer Open");
  await capture("real-partial-pickup-after-retained-reviewer-pickup", {
    requests: { a: fixture.a.id, staleC: fixture.c.id, retainedB: fixture.b.id },
    batchCalls: batch.count(),
    result,
    readinessCoverage: "Separately retained mixed-readiness confirmation cases",
  });
}

export async function verifyPartialBulkUndo(
  page: Page,
  second: Page,
  orgId: string,
  fixture: MoveFixtures,
  recorder: CoordinationRecorder,
  capture: MoveCapture,
  cAlreadyRestoredAndPickedUp = false,
) {
  await page.goto(`/requests/${fixture.c.id}`);
  // This option requires confirmed saved receipts from the retained continuation above.
  if (!cAlreadyRestoredAndPickedUp) {
    await setCurrentValue(page, orgId, fixture.c, recorder, "62");
    // Pick up stays disabled until the saved value is back from the server. A press before that can't focus it, so
    // its Enter went to the focused Edit Request and opened the editor again, and the Pick up never went.
    await expect(page.getByRole("button", { name: "Pick up", exact: true })).toBeEnabled();
    const pickup = await beginCoordinatedChange(page, orgId, "pickup", [fixture.c.id], recorder, () =>
      page.getByRole("button", { name: "Pick up", exact: true }).press("Enter"),
    );
    await pickup.finish();
  }
  await expect(
    page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true }),
  ).toBeVisible();
  const done = await beginCoordinatedChange(page, orgId, "done", [fixture.c.id], recorder, () =>
    page
      .locator('[data-slot="request-lifecycle-actions"]:visible')
      .getByRole("button", { name: "Mark Done", exact: true })
      .press("Enter"),
  );
  await done.finish();
  await expect(isItLivePrompt(page)).toBeVisible();
  await isItLivePrompt(page).getByRole("button", { name: "Not yet", exact: true }).press("Enter");
  await expect(isItLivePrompt(page)).toBeHidden();
  await pauseStack(page);
  await sidebar(page, "All Requests");
  await selectMoveRows(page, [fixture.a, fixture.b]);
  const batch = await beginCoordinatedChange(page, orgId, "bulk-done", [fixture.a.id, fixture.b.id], recorder, () =>
    bar(page).getByRole("button", { name: "Mark Done", exact: true }).press("Enter"),
  );
  await batch.finish();
  await expect(bulkToast(page)).toHaveCount(1);
  await expect(isItLivePrompt(page)).toBeHidden();
  await expect(bar(page)).toBeHidden();
  await palettePointer(page, true);
  await expect(doneToast(page, fixture.c).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await pauseStack(page);
  await second.goto(`/requests/${fixture.a.id}`);
  await second
    .getByRole("region", { name: "Activity", exact: true })
    .getByRole("button", { name: "Record release", exact: true })
    .press("Enter");
  // #277: the release form opens in its Journey popup, dated today.
  const form = second.getByRole("dialog", { name: "Record release", exact: true });
  await expect(form.getByLabel("Release evidence", { exact: true })).toBeVisible();
  const current = form.getByLabel(/^Value before release/);
  if (await current.count()) await current.fill("62");
  await form
    .getByLabel("Release evidence", { exact: true })
    .fill("175 retained fixture: real Release before partial bulk Undo");
  await form.getByRole("checkbox", { name: "The agreed audience received this work", exact: true }).check();
  const release = await beginCoordinatedChange(second, orgId, "release", [fixture.a.id], recorder, () =>
    form.getByRole("button", { name: "Mark as released", exact: true }).press("Enter"),
  );
  await release.finish();
  await expect(form).toBeHidden();
  await expect(toastRegion(page).locator("ol")).toHaveAttribute("data-expanded", "true");
  const item = await bulkToast(page).elementHandle();
  expect(item).not.toBeNull();
  const undo = await beginCoordinatedChange(page, orgId, "undo", [fixture.a.id, fixture.b.id], recorder, async () => {
    const button = bulkToast(page).getByRole("button", { name: "Undo", exact: true });
    await button.focus();
    await button.press("Enter");
    await page.keyboard.press("Enter");
  });
  const outcomes = await undo.received();
  await undo.finish();
  expect(outcomes.filter((result) => result.success === true)).toHaveLength(1);
  expect(outcomes.filter((result) => typeof result.error === "string")).toHaveLength(1);
  await expect
    .poll(() => item!.evaluate((node) => node.isConnected && /1 of 2 couldn’t be undone/.test(node.textContent ?? "")))
    .toBe(true);
  await expect(toastRegion(page)).toContainText(fixture.a.code);
  await expect(toastRegion(page)).toContainText(
    String(outcomes.find((result) => typeof result.error === "string")!.error),
  );
  await expect
    .poll(() =>
      item!.evaluate((node) => [...node.querySelectorAll("button")].some((button) => button.textContent === "Undo")),
    )
    .toBe(false);
  await palettePointer(page, true);
  await capture("actual-partial-bulk-undo-one-shot-single-pointer-preserved", { calls: undo.count(), outcomes });
  // The palette must still execute C's single operation, never either bulk ID.
  const singleUndo = await beginCoordinatedChange(page, orgId, "undo", [fixture.c.id], recorder, () =>
    runPaletteCommand(page, "Undo Mark Done", undefined, "Control+k"),
  );
  await singleUndo.finish();
  await palettePointer(page, false);
}
