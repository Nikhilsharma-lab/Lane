import { expect, type Page } from "@playwright/test";
import { beginCoordinatedChange, forbidTriage, type CoordinationRecorder } from "./move-coordination-transport";
import { navigationSurfaces, type NavigationRequest } from "./request-navigation";
import { toastRegion } from "./mark-done-undo";
import { streamedIn } from "./streamed";

export type MoveFixtures = { a: NavigationRequest; b: NavigationRequest; c: NavigationRequest; reviewerName: string };
export type MoveCapture = (name: string, receipt?: unknown) => Promise<void>;
export const row = (page: Page, request: NavigationRequest) => page.locator(`#request-row-${request.id}`);
export const bar = (page: Page) => page.locator("[data-request-selection-bar]");
export const confirmation = (page: Page) => page.getByRole("dialog", { name: "Pick up anyway?", exact: true });
export const bulkToast = (page: Page) =>
  toastRegion(page)
    .locator("li")
    .filter({ has: page.getByText("2 Requests marked Done", { exact: true }) });
export async function chooseMoveProject(page: Page, name: string) {
  // Keep the pointer out of the hover opener during these keyboard flows. A
  // genuine open peek correctly owns Escape before Request selection does.
  for (const label of ["Open navigation", "Expand sidebar"]) {
    const opener = page.getByRole("button", { name: label, exact: true });
    if (!(await opener.isVisible())) continue;
    await opener.press("Enter");
    // The peek puts focus on its first control on the next frame (use-sidebar-peek.ts); take it from there.
    await expect
      .poll(() =>
        page.evaluate(() => Boolean(document.getElementById("lane-sidebar")?.contains(document.activeElement))),
      )
      .toBe(true);
  }
  const link = page
    .getByRole("navigation", { name: "Primary navigation", exact: true })
    .getByRole("link", { name, exact: true });
  await link.focus();
  await expect(link).toBeFocused();
  await link.press("Enter");
  await expect(page.locator("#lane-sidebar")).not.toHaveAttribute("data-peeking", "true");
}
export async function sidebar(page: Page, name: string) {
  await chooseMoveProject(page, name);
  await expect(page.getByRole("dialog", { name: "Navigation", exact: true })).toBeHidden();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/" && (name !== "No Project" || url.searchParams.get("project") === "none"),
  );
}
export async function selectMoveRows(page: Page, requests: NavigationRequest[]) {
  await streamedIn(page);
  for (const request of requests) {
    await expect(row(page, request)).toBeVisible();
    await row(page, request).focus();
    await row(page, request).press("x");
    await expect(row(page, request)).toHaveAttribute("aria-selected", "true");
  }
  await expect(bar(page)).toContainText(`${requests.length} selected`);
}
export async function detail(page: Page, request: NavigationRequest) {
  await row(page, request).locator(`a[href^="/requests/${request.id}"]`).press("Enter");
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${request.id}`);
  await expect(page.getByRole("region", { name: "Journey", exact: true })).toBeVisible();
}
export async function pauseStack(page: Page) {
  await toastRegion(page).locator("ol").hover();
  await expect(toastRegion(page).locator("ol")).toHaveAttribute("data-expanded", "true");
}

/** Only the saved measurement changes. The actual AI action is blocked before dispatch if unexpectedly requested. */
export async function setCurrentValue(
  page: Page,
  orgId: string,
  request: NavigationRequest,
  recorder: CoordinationRecorder,
  value: string,
) {
  await expect(page.getByRole("button", { name: "Edit Request", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit Request", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Edit Request", exact: true });
  const current = dialog.getByLabel("Current value", { exact: true });
  await expect(current).toBeVisible();
  await current.fill(value);
  const submit = dialog.getByRole("button", { name: "Save changes", exact: true });
  await expect(submit).toBeEnabled();
  const gate = await forbidTriage(page, recorder);
  try {
    const change = await beginCoordinatedChange(page, orgId, "edit", [request.id], recorder, () =>
      submit.press("Enter"),
    );
    await Promise.race([change.received(), gate.blocked]);
    await change.finish();
    gate.assertUnused();
    await expect(dialog).toBeHidden();
  } finally {
    await gate.close();
  }
}

export async function prepareMoveCoordination(
  page: Page,
  orgId: string,
  fixture: MoveFixtures,
  recorder: CoordinationRecorder,
  capture: MoveCapture,
  resumeAfterConfirmedEdit = false,
) {
  await page.goto(`/requests/${fixture.c.id}`);
  // Retained-fixture callers may resume only after an exact saved-response/inventory receipt.
  if (!resumeAfterConfirmedEdit) await setCurrentValue(page, orgId, fixture.c, recorder, "");
  await expect(page.getByText("Required before pickup", { exact: true })).toBeVisible();
  await capture("current-value-empty-without-ai");
  await page.goto(`/requests/${fixture.b.id}`);
  const panel = page.getByRole("region", { name: "Reviewers", exact: true });
  // #279: Add reviewer is an Arc popover, portalled outside the section.
  await panel.getByRole("button", { name: "Add reviewer", exact: true }).click();
  const popover = page.getByRole("dialog", { name: "Add reviewer", exact: true });
  await popover
    .getByRole("option")
    .filter({ has: page.getByText(fixture.reviewerName, { exact: true }) })
    .click();
  const change = await beginCoordinatedChange(page, orgId, "reviewers", [fixture.b.id], recorder, () =>
    popover.getByRole("button", { name: "Add reviewer", exact: true }).press("Enter"),
  );
  await change.finish();
  await expect(panel.getByRole("listitem").filter({ hasText: fixture.reviewerName })).toContainText("Waiting");
  await capture("existing-optional-reviewer-waiting");
}

/** No lifecycle writes: real selection, one confirmation, Cancel/Escape and native history invalidation. */
export async function verifyMoveCancellations(
  page: Page,
  orgId: string,
  fixture: MoveFixtures,
  recorder: CoordinationRecorder,
  capture: MoveCapture,
  surfaces: readonly (typeof navigationSurfaces)[number][] = navigationSurfaces,
) {
  for (const surface of surfaces) {
    await page.setViewportSize({ width: surface.width, height: 900 });
    await page.emulateMedia({ colorScheme: surface.colorScheme });
    // Sidebar scopes at / intentionally replace history. Enter the list from a
    // real detail route so native Back/Forward traverses genuine app entries.
    await page.goto(`/requests/${fixture.a.id}`);
    await expect(page.getByRole("region", { name: "Journey", exact: true })).toBeVisible();
    // The composer's preload marks a hydrated page: before that, Expand sidebar is drawn but doesn't answer yet.
    await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 30_000 });
    await sidebar(page, "All Requests");
    await selectMoveRows(page, [fixture.a, fixture.b, fixture.c]);
    const change = await beginCoordinatedChange(
      page,
      orgId,
      "bulk-pickup",
      [fixture.a.id, fixture.b.id],
      recorder,
      () => bar(page).getByRole("button", { name: "Pick up", exact: true }).press("Enter"),
    );
    await expect(confirmation(page)).toBeVisible();
    await expect(confirmation(page)).toContainText(fixture.b.code);
    await expect(confirmation(page).getByRole("listitem")).toHaveCount(1);
    await expect(confirmation(page)).not.toContainText(fixture.c.code);
    await capture(`${surface.width}-${surface.colorScheme}-one-confirmation-mixed-readiness`);
    await confirmation(page).getByRole("button", { name: "Cancel", exact: true }).press("Enter");
    await expect(confirmation(page)).toBeHidden();
    await change.cancelled();
    await expect(bar(page)).toContainText("3 selected");
    await expect(page.locator("#lane-sidebar")).not.toHaveAttribute("data-peeking", "true");
    await row(page, fixture.c).focus();
    await page.keyboard.press("Escape");
    await expect(bar(page)).toBeHidden();
    await selectMoveRows(page, [fixture.a, fixture.b, fixture.c]);
    const history = await beginCoordinatedChange(
      page,
      orgId,
      "bulk-pickup",
      [fixture.a.id, fixture.b.id],
      recorder,
      () => bar(page).getByRole("button", { name: "Pick up", exact: true }).press("Enter"),
    );
    await expect(confirmation(page)).toBeVisible();
    if (surface.width < 640) {
      // #263: on a phone the confirmation is a bottom panel, and Back closes it first, staying on the list.
      await page.goBack();
      await expect(confirmation(page)).toBeHidden();
      await expect(page).toHaveURL((url) => url.pathname === "/");
      await expect
        .poll(() => page.evaluate(() => (window.history.state as { lanePopup?: string } | null)?.lanePopup ?? null))
        .toBeNull();
    }
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === `/requests/${fixture.a.id}`);
    await page.goForward();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    if (await confirmation(page).isVisible())
      await confirmation(page).getByRole("button", { name: "Pick up anyway", exact: true }).press("Enter");
    await expect(confirmation(page)).toBeHidden();
    await expect(bar(page)).toBeHidden();
    await history.cancelled();
    await capture(`${surface.width}-${surface.colorScheme}-navigation-scope-return-zero-write`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await detail(page, fixture.b);
  const single = await beginCoordinatedChange(page, orgId, "pickup", [fixture.b.id], recorder, () =>
    page.getByRole("button", { name: "Pick up", exact: true }).press("Enter"),
  );
  await expect(confirmation(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await page.goForward();
  await expect(page).toHaveURL((url) => url.pathname === `/requests/${fixture.b.id}`);
  if (await confirmation(page).isVisible())
    await confirmation(page).getByRole("button", { name: "Pick up anyway", exact: true }).press("Enter");
  await expect(confirmation(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Pick up", exact: true })).toBeVisible();
  await single.cancelled();
  await capture("detail-confirmation-native-navigation-return-zero-write");
}
