/**
 * #635: the Request page in the Inbox layout. The bar (Back, the stepper on a deep link, the one next step or who it
 * waits on, the panel toggle), the title in the bar once it scrolls away, the Conversation jump, and the side panel:
 * the Requester's card, the editable properties, the Requester's other Requests under `seeable`, ] folding it for
 * good, and the popup below the 1080px dock width.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, hydrated, seedComment, seedRoleRequest } from "./helpers/role-workspace";
import { settled } from "./helpers/settled";

const bar = (page: Page) => page.locator('[data-slot="page-strip"]').first();
const panel = (page: Page) => page.getByRole("complementary", { name: "Details", exact: true });
const stepper = (page: Page) => page.getByRole("group", { name: /^Request \d+ of \d+ in the list$/ });

/** Sets a Request's age and, for work in progress, who has it. */
async function shape(id: string, daysAgo: number, assignedTo?: string) {
  await withE2EDatabase(
    (sql) =>
      sql`update requests set created_at = now() - make_interval(days => ${daysAgo}),
        status = ${assignedTo ? "in_progress" : "open"}, assigned_to = ${assignedTo ?? null},
        picked_up_at = ${assignedTo ? sql`now()` : null} where id = ${id}`,
  );
}

test("the Request page's bar, stepper, side panel and fold, for each role (#635)", async ({ browser }, info) => {
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Inbox Layout");
  try {
    const { admin, member, guest, viewer } = team.people;
    const orgId = team.orgId;
    const older = await seedRoleRequest(orgId, admin, "Saved cards vanish after an update");
    const newer = await seedRoleRequest(orgId, admin, "Checkout asks for the card again");
    const working = await seedRoleRequest(orgId, admin, "Receipts arrive twice");
    const guestOlder = await seedRoleRequest(orgId, guest, "The invoice page is blank", { guestSubmission: true });
    const guestNewer = await seedRoleRequest(orgId, guest, "Export drops the last row", { guestSubmission: true });
    await shape(guestOlder, 6);
    await shape(older, 5);
    await shape(newer, 4);
    await shape(guestNewer, 3);
    await shape(working, 2, admin.id);
    await seedComment(newer, member, "Seen on iOS too.");
    await seedComment(newer, admin, "Thanks, looking.");
    // The list's default order: Open newest first (guestNewer, newer, older, guestOlder), then In progress (working).

    // Admin, from a link: Back, the stepper in the default order, the next step and the toggle.
    const page = admin.page;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/requests/${newer}`);
    await expect(bar(page).getByRole("link", { name: "Back to Requests" })).toBeVisible();
    await expect(stepper(page)).toHaveAccessibleName("Request 2 of 5 in the list");
    await expect(stepper(page)).toContainText("2 of 5");
    await expect(bar(page).getByRole("button", { name: "Pick up", exact: true })).toBeVisible();
    const toggle = bar(page).getByRole("button", { name: "Hide details" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    // The side panel: the card, the properties and the Requester's other Requests, newest first.
    await expect(panel(page)).toContainText("Ada Admin");
    await expect(panel(page).getByRole("combobox", { name: /^Priority: / })).toBeVisible();
    const others = panel(page).getByRole("region", { name: "Other Requests" });
    await expect(others.getByRole("link")).toHaveText([/Receipts arrive twice/, /Saved cards vanish/]);
    await page.screenshot({ path: info.outputPath("admin-1440.png") });

    // Conversation (2) moves focus and scroll to the Conversation.
    await hydrated(page.getByRole("link", { name: "Conversation (2)" }));
    await page.getByRole("link", { name: "Conversation (2)" }).click();
    await expect(page.locator("#conversation-heading")).toBeFocused();
    await expect(page.locator("#conversation-heading")).toBeInViewport();

    // The title shows in the bar once it scrolls away, and goes once it's back.
    await page.setViewportSize({ width: 1440, height: 420 });
    await page.locator("[data-detail-body]").evaluate((body) => body.scrollTo({ top: body.scrollHeight }));
    await expect(bar(page).locator("[data-detail-bar-title]")).toHaveText("Checkout asks for the card again");
    await page.locator("[data-detail-body]").evaluate((body) => body.scrollTo({ top: 0 }));
    await expect(bar(page).locator("[data-detail-bar-title]")).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 900 });

    // A property changed in the side panel saves. The picker shows High at once; the reload waits for the save's
    // answer, setRequestPriority(id, "high", context), or it reads the Request before the save lands.
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        (response.request().postData() ?? "").startsWith(`["${newer}","high",`),
    );
    await panel(page)
      .getByRole("combobox", { name: /^Priority: / })
      .click();
    await page.getByRole("option", { name: "High" }).click();
    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(panel(page).getByRole("combobox", { name: "Priority: High" })).toBeVisible();

    // J and K step through the default order; the last Request disables next, the first previous.
    await expect(stepper(page)).toContainText("2 of 5");
    await hydrated(stepper(page).getByRole("button", { name: "Next Request" }));
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${older}$`));
    await expect(stepper(page)).toContainText("3 of 5");
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${guestOlder}$`));
    await expect(stepper(page)).toContainText("4 of 5");
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${working}$`));
    await expect(stepper(page).getByRole("button", { name: "Next Request" })).toBeDisabled();
    // Admin has the work in progress: Mark Done is theirs.
    await expect(bar(page).getByRole("button", { name: "Mark Done", exact: true })).toBeVisible();
    await page.goto(`/requests/${guestNewer}`);
    await expect(stepper(page)).toContainText("1 of 5");
    await expect(stepper(page).getByRole("button", { name: "Previous Request" })).toBeDisabled();

    // ] folds the panel; it stays folded after a reload and on the next Request, and ] brings it back.
    await hydrated(toggle);
    await page.keyboard.press("]");
    await expect(panel(page)).toHaveCount(0);
    await expect(bar(page).getByRole("button", { name: "Show details" })).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await expect(page.locator("#request-title")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    await expect(stepper(page)).toContainText("1 of 5");
    await hydrated(stepper(page).getByRole("button", { name: "Next Request" }));
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${newer}$`));
    await expect(panel(page)).toHaveCount(0);
    // Folded, the state line carries Status and Priority.
    await expect(page.getByRole("group", { name: /^Properties: Open/ })).toBeVisible();
    await page.keyboard.press("]");
    await expect(panel(page)).toBeVisible();

    // At 1024 the toggle opens the panel in the popup; at 390 that popup is a bottom sheet.
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(panel(page)).toBeHidden();
      const show = bar(page).getByRole("button", { name: "Show details" });
      await show.click();
      const dialog = page.getByRole("dialog", { name: "Details" });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("Ada Admin");
      if (width === 390) {
        // The sheet slides up from below the screen: measure it once it rests.
        await settled(dialog);
        const box = (await dialog.boundingBox())!;
        expect(Math.round(box.y + box.height), "the sheet meets the bottom of the screen").toBeGreaterThanOrEqual(799);
        expect(Math.round(box.width)).toBeGreaterThanOrEqual(388);
      }
      await page.screenshot({ path: info.outputPath(`admin-popup-${width}.png`) });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(show).toBeFocused();
      const edge = await bar(page).evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(edge, `the bar fits at ${width}px`).toBeLessThanOrEqual(1);
    }

    // A Member who isn't the one to take the next step reads who it's waiting on.
    await member.page.setViewportSize({ width: 1440, height: 900 });
    await member.page.goto(`/requests/${working}`);
    await expect(bar(member.page)).toContainText("Waiting on Ada Admin to mark it Done");
    await expect(bar(member.page).getByRole("button", { name: "Mark Done", exact: true })).toHaveCount(0);
    await member.page.screenshot({ path: info.outputPath("member-1440.png") });

    // A Viewer: the read-only line, no action and no comment box.
    await viewer.page.setViewportSize({ width: 1440, height: 900 });
    await viewer.page.goto(`/requests/${newer}`);
    await expect(bar(viewer.page)).toContainText("You can read this Request but not change it.");
    await expect(bar(viewer.page).getByRole("button", { name: "Pick up", exact: true })).toHaveCount(0);
    await expect(viewer.page.getByRole("combobox", { name: "Comment" })).toHaveCount(0);
    await expect(panel(viewer.page).getByRole("combobox", { name: /^Priority: / })).toHaveCount(0);
    await viewer.page.screenshot({ path: info.outputPath("viewer-1440.png") });

    // A Guest: what their submission waits for, their own card with its Guest badge, and only their own Requests.
    await guest.page.setViewportSize({ width: 1440, height: 900 });
    await guest.page.goto(`/requests/${guestNewer}`);
    await expect(bar(guest.page)).toContainText("Waiting for a Member to take this on");
    await expect(panel(guest.page)).toContainText("Gita Guest");
    await expect(panel(guest.page)).toContainText("Guest");
    await expect(panel(guest.page).getByRole("region", { name: "Other Requests" }).getByRole("link")).toHaveText([
      /The invoice page is blank/,
    ]);
    await expect(panel(guest.page)).not.toContainText("Saved cards vanish");
    await expect(stepper(guest.page)).toContainText("1 of 2");
    await guest.page.screenshot({ path: info.outputPath("guest-1440.png") });
  } finally {
    await team.close();
  }
});
