import { expect, type Page } from "@playwright/test";
import { isItLivePrompt } from "./journey";
import { doneToast } from "./mark-done-undo";
import { beginCoordinatedChange, type CoordinationRecorder } from "./move-coordination-transport";
import {
  bar,
  bulkToast,
  chooseMoveProject,
  detail,
  pauseStack,
  row,
  selectMoveRows,
  sidebar,
  type MoveCapture,
  type MoveFixtures,
} from "./request-move-coordination";

/** Real preview-only navigation must invalidate presentation without losing the saved operation's explicit Undo. */
async function verifyPendingPreview(
  page: Page,
  orgId: string,
  fixture: MoveFixtures,
  recorder: CoordinationRecorder,
  capture: MoveCapture,
  change: "replace" | "close",
) {
  await sidebar(page, "All Requests");
  const preview = page.getByRole("region", { name: "Request preview", exact: true });
  // #636: the preview follows the focused row.
  await row(page, fixture.b).focus();
  await expect(preview).toHaveAttribute("data-request-id", fixture.b.id);
  const button = preview
    .locator('[data-slot="request-lifecycle-actions"]:visible')
    .getByRole("button", { name: "Mark Done", exact: true });
  await expect(button).toBeVisible();
  const originalUrl = page.url();
  const done = await beginCoordinatedChange(
    page,
    orgId,
    "done",
    [fixture.b.id],
    recorder,
    () => button.press("Enter"),
    true,
  );
  await done.received();
  if (change === "replace") {
    // J/K operates the actual list/preview keys. A group header may take one step.
    await row(page, fixture.b).focus();
    for (let step = 0; step < 3 && (await preview.getAttribute("data-request-id")) === fixture.b.id; step++)
      await page.keyboard.press("k");
    await expect(preview).not.toHaveAttribute("data-request-id", fixture.b.id);
    const nextId = await preview.getAttribute("data-request-id");
    expect(nextId).toBeTruthy();
    await expect(page.locator(`#request-row-${nextId}`)).toBeFocused();
  } else {
    // #636: Space folds the preview away (Esc no longer closes it); focus stays on the row.
    await row(page, fixture.b).focus();
    await page.keyboard.press("Space");
    await expect(preview).toBeHidden();
    await expect(row(page, fixture.b)).toBeFocused();
  }
  const focused = await page.locator(":focus").elementHandle();
  expect(focused).not.toBeNull();
  const nextPreview = change === "replace" ? await preview.getAttribute("data-request-id") : null;
  await done.finish();
  await expect(page).toHaveURL(originalUrl);
  await expect(isItLivePrompt(page)).toBeHidden();
  await expect.poll(() => focused!.evaluate((node) => node.isConnected && node === document.activeElement)).toBe(true);
  if (nextPreview) {
    await expect(preview).toHaveAttribute("data-request-id", nextPreview);
    // The held server action can serialize this new preview's read; wait for its content only after delivery.
    await expect(preview.locator("[data-detail-title]").getByRole("heading", { level: 2 })).toBeVisible();
  } else await expect(preview).toBeHidden();
  await expect(doneToast(page, fixture.b).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await pauseStack(page);
  await capture(`saved-preview-${change}-no-stale-prompt-or-focus`, {
    requestId: fixture.b.id,
    previewAfter: nextPreview,
    unchangedPath: new URL(originalUrl).pathname,
    calls: done.count(),
  });
  const undo = await beginCoordinatedChange(page, orgId, "undo", [fixture.b.id], recorder, () =>
    doneToast(page, fixture.b).getByRole("button", { name: "Undo", exact: true }).press("Enter"),
  );
  await undo.finish();
  await expect(row(page, fixture.b)).toHaveAccessibleName(/In progress/);
  // #636: the list's preview has no Close. The fold is kept per browser, so it is unfolded for what follows.
  if (change === "close") {
    await row(page, fixture.b).focus();
    await page.keyboard.press("Space");
    await expect(preview).toBeVisible();
  }
  await capture(`saved-preview-${change}-explicit-undo-retained`);
}

/** Preview-only changes and native route changes each keep settlement without reviving old presentation. */
export async function verifyPendingMoveNavigation(
  page: Page,
  orgId: string,
  fixture: MoveFixtures,
  recorder: CoordinationRecorder,
  capture: MoveCapture,
) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await verifyPendingPreview(page, orgId, fixture, recorder, capture, "replace");
  await verifyPendingPreview(page, orgId, fixture, recorder, capture, "close");
  await sidebar(page, "All Requests");
  await detail(page, fixture.b);
  const single = await beginCoordinatedChange(
    page,
    orgId,
    "done",
    [fixture.b.id],
    recorder,
    () =>
      page
        .locator('[data-slot="request-lifecycle-actions"]:visible')
        .getByRole("button", { name: "Mark Done", exact: true })
        .press("Enter"),
    true,
  );
  await single.received();
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await page.goForward();
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${fixture.b.id}`);
  await page.locator("#lane-main").focus();
  await single.finish();
  await expect(page.locator("#lane-main")).toBeFocused();
  await expect(isItLivePrompt(page)).toBeHidden();
  await expect(doneToast(page, fixture.b).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await pauseStack(page);
  await capture("saved-single-navigation-return-no-stale-prompt-or-focus");
  const undo = await beginCoordinatedChange(page, orgId, "undo", [fixture.b.id], recorder, () =>
    doneToast(page, fixture.b).getByRole("button", { name: "Undo", exact: true }).press("Enter"),
  );
  await undo.finish();
  await sidebar(page, "All Requests");
  await selectMoveRows(page, [fixture.b, fixture.c]);
  const heldUrl = page.url();
  const batch = await beginCoordinatedChange(
    page,
    orgId,
    "bulk-done",
    [fixture.b.id, fixture.c.id],
    recorder,
    () => bar(page).getByRole("button", { name: "Mark Done", exact: true }).press("Enter"),
    true,
  );
  await batch.received();
  for (const scope of ["No Project", "All Requests"]) {
    await chooseMoveProject(page, scope);
    await expect(page.getByRole("dialog", { name: "Navigation", exact: true })).toBeHidden();
    await expect(
      page
        .getByRole("navigation", { name: "Primary navigation", exact: true })
        .getByRole("link", { name: scope, exact: true }),
    ).toHaveAttribute("aria-current", "page");
    // Local scope changes immediately; #172 deliberately holds URL mirroring until the write settles.
    await expect(page).toHaveURL(heldUrl);
  }
  await expect(bar(page)).toBeHidden();
  await page.locator("#lane-main").focus();
  const announcements = await page.locator('[data-slot="list-announcer"]').allTextContents();
  await batch.finish();
  await expect(page.locator("#lane-main")).toBeFocused();
  await expect(bar(page)).toBeHidden();
  await expect(bulkToast(page)).toHaveCount(0);
  await expect(isItLivePrompt(page)).toBeHidden();
  await expect.poll(() => page.locator('[data-slot="list-announcer"]').allTextContents()).toEqual(announcements);
  await capture("saved-bulk-navigation-scope-return-no-stale-summary-selection-or-focus", {
    batchCalls: batch.count(),
    navigationScopes: ["All Requests", "No Project", "All Requests"],
    requestIds: [fixture.b.id, fixture.c.id],
  });
}
