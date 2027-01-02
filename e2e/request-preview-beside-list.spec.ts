import { expect, test, type Locator, type Page, type TestInfo } from "./helpers/test";
import { cleanupTestWorkspace, e2eDatabase } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { settled } from "./helpers/settled";
import { streamedIn } from "./helpers/streamed";

/**
 * #636 (spec #631, decision #597): the Requests list in the Triage layout. Focus drives the preview: on arrival it
 * shows the first Request, J and K move it, a click previews without navigating and Enter opens the page. Space folds
 * the preview to today's one-line rows and the side panel with it; ] folds the panel alone; both survive a reload and
 * the panel's fold is the Request page's. The panel docks from a 1080px window where the list keeps more than 680px
 * beside it, and otherwise opens in the popup while the preview stays; at the 680px list-area rule the list stands
 * alone and opening goes to the page. The summary takes the
 * preview's place, sits beside the list on desktop and is the phone's bottom panel. Before #636 (#273) the preview
 * opened with Space at 1280px and wider.
 */

const ROW = '[data-request-grid] [role="row"][data-request-id]';
const TITLES = [
  "Checkout button sits under the keyboard on narrow phone screens during payment",
  "Receipt emails show the wrong currency for customers outside Europe",
  "Pricing page loads slowly on the first visit from a search result",
  "Invoices need a PDF download for finance teams",
  "Onboarding checklist forgets the steps a person already finished",
  "Search results hide archived Projects without saying so",
];

type Box = { x: number; y: number; width: number; height: number };
const right = (box: Box) => box.x + box.width;

async function seed(orgId: string, userId: string) {
  const sql = e2eDatabase();
  try {
    const [{ id: project }] =
      await sql`INSERT INTO projects (org_id, name, created_by) VALUES (${orgId}, 'Checkout and billing', ${userId}) RETURNING id`;
    const labels: string[] = [];
    for (const [name, colour] of [
      ["Accessibility", "blue"],
      ["Mobile web", "green"],
    ])
      labels.push(
        (
          await sql`INSERT INTO workspace_labels (org_id, name, colour, created_by) VALUES (${orgId}, ${name}, ${colour}, ${userId}) RETURNING id`
        )[0].id as string,
      );
    const ids: string[] = [];
    // The first title is the newest, so the list shows them in this order.
    for (const title of TITLES)
      ids.push(
        (
          await sql`
      INSERT INTO requests ${sql({ org_id: orgId, title, description: "Seeded for the Triage layout check.", created_by: userId, project_id: project, label_keys: labels, assigned_to: userId })} RETURNING id`
        )[0].id as string,
      );
    for (const [index, id] of ids.entries())
      await sql`UPDATE requests SET created_at = now() - make_interval(hours => ${index + 1}) WHERE id = ${id}`;
    return ids;
  } finally {
    await sql.end();
  }
}

/** No row of the list reaches into `panel`. */
async function besideList(page: Page, panel: Locator) {
  const panelBox = (await panel.boundingBox())!;
  for (const box of await page
    .locator(ROW)
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().toJSON() as Box)))
    expect(right(box), "a row reaches under the panel").toBeLessThanOrEqual(panelBox.x + 0.5);
}

async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}

/** The list's own width: Lane's main area, whatever the sidebar takes. */
const listWidth = (page: Page) =>
  page
    .locator('[data-slot="requests-workspace"]')
    .filter({ visible: true })
    .evaluate((element) => element.getBoundingClientRect().width);

test("the Requests list in the Triage layout (#636)", async ({ page, browser }, info) => {
  test.setTimeout(400_000);
  let owner: TestUser | undefined;
  try {
    owner = await createTestUser("preview-beside-list");
    await page.setViewportSize({ width: 1440, height: 900 });
    const orgId = await provisionAndSignIn(page, owner, {
      name: "Beside Owner",
      workspaceName: "Preview beside the list",
    });
    const ids = await seed(orgId, owner.id);
    await page.goto("/");
    await streamedIn(page);
    const rows = page.locator(ROW);
    await expect(rows).toHaveCount(TITLES.length);
    const preview = page.getByRole("region", { name: "Request preview" });
    const summary = page.getByRole("region", { name: "List summary" });
    const panel = preview.getByRole("complementary", { name: "Details", exact: true });
    const stepper = preview.getByRole("group", { name: /^Request \d+ of \d+ in the list$/ });
    // The one on screen: just after a load or Back, a streamed copy can still be in the page, hidden.
    const row = (index: number) => page.locator(`${ROW}[data-request-id="${ids[index]}"]`).filter({ visible: true });

    await test.step("on arrival the first Request is in the preview, and at 1440 all three panes show", async () => {
      await settled(preview);
      await expect(preview).toHaveAttribute("data-request-id", ids[0]);
      await expect(preview.getByRole("heading", { level: 2, name: TITLES[0], exact: true })).toBeVisible();
      await expect(panel).toBeVisible();
      await expect(panel).toContainText("Beside Owner");
      await besideList(page, preview);
      // The Triage row, title first (spec #715): the title and the age, then the quiet meta line with the code. The
      // Requester shows only when Display's Requester switch is on.
      await expect(row(0).locator("[data-request-code]")).toHaveText(/^LAN-\d+$/);
      await expect(row(0)).not.toContainText("Beside Owner");
      await expect(row(0).locator("time")).toHaveText("1h ago");
      await expect(row(0).locator('[data-row-property="project"]')).toBeVisible();
      await expect(row(0).locator('[data-row-property="pickedUpBy"]')).toBeVisible();
      await expect(stepper).toHaveAccessibleName(`Request 1 of ${TITLES.length} in the list`);
      await expect(stepper).toContainText(`1 of ${TITLES.length}`);
      // The previewed row points to the preview; its sections are h3 under the h2 title, in one reading column.
      await expect(row(0)).toHaveAttribute("aria-controls", (await preview.getAttribute("id"))!);
      await expect(row(1)).not.toHaveAttribute("aria-controls", /.+/);
      await expect(preview.getByRole("heading", { level: 2 })).toHaveCount(1);
      await expect(preview.getByRole("heading", { level: 3, name: "Problem to solve", exact: true })).toBeAttached();
      await expect(preview.getByRole("tab")).toHaveCount(0);
      await shot(page, info, "triage-1440");
      await page.emulateMedia({ colorScheme: "dark" });
      await shot(page, info, "triage-1440-dark");
      await page.emulateMedia({ colorScheme: "light" });
    });

    await test.step("J and K move the preview, a click previews without navigating, and Enter opens the page", async () => {
      await row(0).focus();
      await page.keyboard.press("j");
      await expect(row(1)).toBeFocused();
      await expect(preview).toHaveAttribute("data-request-id", ids[1]);
      await expect(stepper).toContainText(`2 of ${TITLES.length}`);
      await page.keyboard.press("ArrowDown");
      await expect(preview).toHaveAttribute("data-request-id", ids[2]);
      await page.keyboard.press("k");
      await expect(preview).toHaveAttribute("data-request-id", ids[1]);
      // The focused row's ring is drawn inside the row.
      const ring = await row(1).evaluate((element) => {
        const style = getComputedStyle(element);
        return { offset: Number.parseFloat(style.outlineOffset), width: Number.parseFloat(style.outlineWidth) };
      });
      expect(ring.offset).toBeLessThanOrEqual(-ring.width);
      const listUrl = page.url();
      await row(3).locator("a[data-request-title]").click();
      await expect(preview).toHaveAttribute("data-request-id", ids[3]);
      await expect(row(3)).toBeFocused();
      expect(page.url()).toBe(listUrl);
      // The stepper steps along the list and keeps focus on the button pressed.
      await stepper.getByRole("button", { name: "Next Request" }).click();
      await expect(preview).toHaveAttribute("data-request-id", ids[4]);
      await expect(preview.getByRole("button", { name: "Next Request" })).toBeFocused();
      await row(3).focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/requests/${ids[3]}$`));
      // The address changes before the page arrives. Back from the page once it is there: it is the page that
      // remembers which row to hand focus back to, and on a slow database it isn't there yet when the address is.
      await expect(page.getByRole("heading", { level: 1, name: TITLES[3], exact: true })).toBeVisible();
      await expect(page.locator('[data-slot="request-workspace-keyboard"][data-ready="true"]')).toHaveCount(1);
      await page.goBack();
      await expect(row(3)).toBeFocused();
      await expect(preview).toHaveAttribute("data-request-id", ids[3]);
    });

    await test.step("Esc clears checked rows and leaves the preview", async () => {
      await page.keyboard.press("x");
      await expect(row(3)).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Escape");
      await expect(row(3)).toHaveAttribute("aria-selected", "false");
      await expect(preview).toBeVisible();
    });

    await test.step("Space folds the preview to one-line rows, the panel with it, and the fold survives a reload", async () => {
      await page.keyboard.press("Space");
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
      await expect(row(0)).toHaveAttribute("data-compact-row", "true");
      await expect(row(0).locator('[data-row-property="requestType"]')).toBeVisible();
      await expect(page.getByRole("button", { name: "Show preview" })).toHaveAttribute("aria-pressed", "false");
      await shot(page, info, "folded-1440");
      // Folded, a click opens the page.
      await row(2).locator("a[data-request-title]").click();
      await expect(page).toHaveURL(new RegExp(`/requests/${ids[2]}$`));
      await page.goBack();
      await page.reload();
      await streamedIn(page);
      await expect(row(0)).toHaveAttribute("data-compact-row", "true");
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
      await page.getByRole("button", { name: "Show preview" }).click();
      await settled(preview);
      await expect(panel).toBeVisible();
      await expect(row(0)).toHaveAttribute("data-triage-row", "");
    });

    await test.step("] folds the panel alone; the fold survives a reload and is the Request page's too", async () => {
      await row(0).focus();
      await page.keyboard.press("]");
      await expect(panel).toHaveCount(0);
      await expect(preview).toBeVisible();
      await expect(preview.getByRole("button", { name: "Show details" })).toHaveAttribute("aria-pressed", "false");
      await page.reload();
      await streamedIn(page);
      await settled(preview);
      await expect(panel).toHaveCount(0);
      await page.goto(`/requests/${ids[0]}`);
      await expect(page.locator("#request-title")).toBeVisible();
      await expect(page.getByRole("complementary", { name: "Details", exact: true })).toHaveCount(0);
      await page.goBack();
      await settled(preview);
      // ] works from the row while the preview's content is still on its way.
      await row(0).focus();
      await page.keyboard.press("]");
      await expect(panel).toBeVisible();
    });

    await test.step("the panel docks only where all three panes fit, and the list stands alone at 680px", async () => {
      // 1440 and 1280: the list's area keeps more than 680px beside the docked panel.
      for (const width of [1440, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        expect((await listWidth(page)) - 320).toBeGreaterThan(680);
        await expect(panel).toBeVisible();
        await besideList(page, preview);
      }
      await shot(page, info, "triage-1280");
      // 1256, 1080 and 1079: the window can't fit all three, so the panel opens in the popup and the preview stays.
      // From 1080 the panel would dock, but it never takes the preview's width.
      for (const width of [1256, 1080, 1079]) {
        await page.setViewportSize({ width, height: 900 });
        if (width >= 1080) expect((await listWidth(page)) - 320).toBeLessThanOrEqual(680);
        await expect(panel).toHaveCount(0);
        await settled(preview);
        await besideList(page, preview);
        const show = preview.getByRole("button", { name: "Show details" });
        await expect(show).toHaveAttribute("aria-haspopup", "dialog");
        await show.click();
        const dialog = page.getByRole("dialog", { name: "Details" });
        await expect(dialog).toContainText("Beside Owner");
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        // ] from the row opens the same popup.
        await row(0).focus();
        await page.keyboard.press("]");
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
      }
      await shot(page, info, "triage-1080");
      // Back at a wide window the panel docks again, with its fold as it was.
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(panel).toBeVisible();
      await expect(page.getByRole("dialog", { name: "Details" })).toHaveCount(0);
      // The 680px rule, without a docked panel: one pixel either side of it.
      await page.setViewportSize({ width: 1024, height: 800 });
      await expect(preview).toBeVisible();
      const gutter = 1024 - (await listWidth(page));
      await page.setViewportSize({ width: 681 + gutter, height: 800 });
      expect(await listWidth(page)).toBe(681);
      await expect(preview).toBeVisible();
      await page.setViewportSize({ width: 680 + gutter, height: 800 });
      expect(await listWidth(page)).toBe(680);
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^(Show|Hide) preview$/ })).toHaveCount(0);
      // Alone, Space folds nothing and a click opens the page.
      await row(1).focus();
      await page.keyboard.press("Space");
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
      await row(1).locator("a[data-request-title]").click();
      await expect(page).toHaveURL(new RegExp(`/requests/${ids[1]}$`));
      await page.goBack();
      await page.setViewportSize({ width: 1024, height: 800 });
      await settled(preview);
      await expect(page.getByRole("button", { name: "Hide preview" })).toBeVisible();
      // #696 (P2), #718: the bar's only name, the Request's code, shows whole here; Subscribe folds into More actions
      // before it is cut.
      const code = preview.locator('[data-slot="page-strip"]').getByText(/^LAN-\d+$/);
      await expect(code).toBeVisible();
      expect(
        await code.evaluate((element) => element.scrollWidth - element.clientWidth),
        "the preview bar's code is cut at 1024",
      ).toBeLessThanOrEqual(0);
      await shot(page, info, "triage-1024");
    });

    await test.step("the summary takes the preview's place, and its × sits at the header's top corner", async () => {
      await page.getByRole("button", { name: "Open list summary" }).click();
      await settled(summary);
      await expect(page.locator("[data-request-peek]")).toHaveCount(0);
      await besideList(page, summary);
      const box = (await summary.boundingBox())!;
      const close = (await summary.getByRole("button", { name: "Close list summary" }).boundingBox())!;
      const count = (await summary.getByText(/^\d+ matching Requests?$/).boundingBox())!;
      expect(close.y + close.height, "the × sits above the count line").toBeLessThanOrEqual(count.y + 0.5);
      expect(close.y - box.y, "the × sits at the panel's top").toBeLessThanOrEqual(16);
      expect(right(box) - right(close), "the × sits at the panel's end").toBeLessThanOrEqual(16);
      await shot(page, info, "summary-1024");
      await summary.getByRole("button", { name: "Close list summary" }).click();
      await expect(summary).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Open list summary" })).toBeFocused();
      await settled(preview);
    });

    await test.step("on a phone the list stands alone, a tap opens the page, and the summary is the bottom panel", async () => {
      const phone = await browser.newContext({
        storageState: await page.context().storageState(),
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      try {
        const tapPage = await phone.newPage();
        await tapPage.goto("/");
        await expect(tapPage.locator(ROW)).toHaveCount(TITLES.length);
        await expect(tapPage.locator("[data-request-peek]")).toHaveCount(0);
        await expect(tapPage.locator(ROW).first()).toHaveAttribute("data-triage-row", "");
        // Arc's 440px rule: rows drop the Project.
        await expect(tapPage.locator(`${ROW} [data-row-property="project"]`).first()).toBeHidden();
        await expect(tapPage.locator("html")).toHaveAttribute("data-popup-sheet", "ready");
        await tapPage.screenshot({ path: info.outputPath("list-phone.png") });
        await tapPage.getByRole("button", { name: "Open list summary" }).tap();
        const sheet = tapPage.getByRole("dialog", { name: "List summary" });
        await expect(sheet).toBeVisible();
        await expect(sheet.getByText(`${TITLES.length} matching Requests`)).toBeVisible();
        await expect(tapPage.getByRole("region", { name: "List summary" })).toHaveCount(0);
        await expect(sheet.getByRole("button", { name: /^Filter Status: Open, 6 Requests$/ })).toBeInViewport({
          ratio: 1,
        });
        await expect
          .poll(async () => {
            const box = (await sheet.boundingBox())!;
            return { top: box.y > 0, bottom: Math.round(box.y + box.height) >= 842 };
          })
          .toEqual({ top: true, bottom: true });
        await sheet.getByRole("button", { name: "Close", exact: true }).tap();
        await expect(sheet).toHaveCount(0);
        await tapPage.locator(`${ROW} a[data-request-title]`).first().tap();
        await expect(tapPage).toHaveURL(new RegExp(`/requests/${ids[0]}$`));
      } finally {
        await phone.close();
      }
    });
  } finally {
    if (owner) {
      await cleanupTestWorkspace(owner.id);
      await deleteTestUser(owner.id);
    }
  }
});
