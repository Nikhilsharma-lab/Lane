import { expect, test, type Page } from "./helpers/test";

import { withE2EDatabase } from "./helpers/database";
import { CONVERSION_RATE } from "./helpers/metric-definitions";
import { createRoleWorkspace, hydrated } from "./helpers/role-workspace";

// 2026-12-12: Settings → Metrics has two sections, Standard metrics then Custom metrics. Members and Admins add a
// Standard metric from its row; only Admins create their own ("Add metric") and see archived metrics ("Show archived",
// at the bottom of Custom metrics). Viewers read both. The metric popup lists all seven Standard metrics to Members and
// Admins (the per-person switches are gone), and "Add 'X'" only to Admins. Escape over the popup: popup-escape-over-
// popup.spec.ts.

const SEVEN = [
  "Task completion rate",
  "Time on task",
  "Error rate",
  "Conversion rate",
  "Feature adoption rate",
  "CSAT",
  "Retention rate",
];

const sections = (page: Page) => ({
  standard: page.getByRole("region", { name: "Standard metrics" }),
  custom: page.getByRole("region", { name: "Custom metrics" }),
});
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`after-${name}.png`), fullPage: true });

/** The New Request composer on the page as it is, on its Metric card, with the metric popup open. */
async function openMetricPopup(page: Page) {
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
  await page.keyboard.press("c");
  const composer = page.getByRole("dialog", { name: "New Request" });
  await composer.getByRole("radio", { name: "Metric", exact: true }).click();
  await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
  const popup = page.getByRole("dialog", { name: "Choose a metric", exact: true });
  const standards = popup.getByRole("listbox", { name: "Metrics", exact: true }).getByRole("group", {
    name: "Standard metrics",
  });
  await expect(standards).toBeVisible();
  return { composer, popup, standards };
}

test("Settings → Metrics: Standard metrics then Custom metrics, for an Admin, a Member and a Viewer", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const workspace = await createRoleWorkspace(browser, "Standard and custom", ["admin", "member", "viewer"]);
  try {
    const { admin, member, viewer } = workspace.people;
    // Tall enough that a screenshot holds both sections: Settings scrolls inside its frame, not the page.
    for (const { page } of [admin, member, viewer]) await page.setViewportSize({ width: 1440, height: 1500 });
    await withE2EDatabase(
      (sql) => sql`
        insert into metric_definitions (org_id, name, unit, how_counted, created_by)
        values (${workspace.orgId}, ${CONVERSION_RATE.name}, 'percent', ${CONVERSION_RATE.howCounted!}, ${admin.id})`,
    );

    await test.step("an Admin sees both sections in order, an Add on each Standard metric, Add metric and Show archived", async () => {
      const page = admin.page;
      await page.goto("/settings/metrics");
      const { standard, custom } = sections(page);
      await expect(standard).toContainText("Add one to use it on Requests.");
      await expect(custom).toContainText("Metrics your workspace has added. Pick them on any Request.");
      await expect(page.getByText("Metric definitions", { exact: true })).toHaveCount(0);
      await expect(page.getByText(/Pass\/fail checks/)).toHaveCount(0);
      await expect(page.getByRole("switch")).toHaveCount(0);
      const adds = standard.getByRole("button");
      expect(await adds.evaluateAll((nodes) => nodes.map((node) => node.textContent))).toEqual(
        SEVEN.map((name) => `Add ${name}`),
      );
      await expect(standard).toContainText("How many people answer 4 or 5 to “How satisfied are you?”");
      const headings = page.getByRole("heading", { level: 3 });
      await expect(headings).toHaveText(["Standard metrics", "Custom metrics"]);
      const addMetric = custom.getByRole("button", { name: "Add metric", exact: true });
      await expect(addMetric).toBeVisible();
      const first = custom.getByRole("link", { name: "Conversion rate", exact: true });
      await expect(first).toBeVisible();
      // #587 review: Add metric is on the Custom metrics heading's line, at its end, and the card starts with a metric.
      const [heading, button, metric, card] = await Promise.all([
        custom.getByRole("heading", { name: "Custom metrics" }).boundingBox(),
        addMetric.boundingBox(),
        first.boundingBox(),
        custom.getByRole("list", { name: "Custom metrics" }).boundingBox(),
      ]);
      expect(button!.y).toBeLessThanOrEqual(heading!.y + heading!.height);
      expect(button!.x).toBeGreaterThan(heading!.x + heading!.width);
      expect(button!.y + button!.height).toBeLessThan(metric!.y);
      expect(button!.x + button!.width).toBeGreaterThanOrEqual(card!.x + card!.width);
      await expect(custom.getByRole("link", { name: "Show archived", exact: true })).toBeVisible();
      await shot(page, "admin-active");
    });

    await test.step("an Admin adds CSAT by keyboard: the questions open, the metric joins Custom metrics, focus returns", async () => {
      const page = admin.page;
      const { standard, custom } = sections(page);
      const add = standard.getByRole("button", { name: "Add CSAT", exact: true });
      await hydrated(add);
      await add.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "CSAT", exact: true });
      const survey = dialog.getByRole("textbox", { name: "Which survey?" });
      await expect(survey).toBeFocused();
      await page.keyboard.type("Support chat");
      await expect(dialog.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Support chat CSAT");
      await shot(page, "admin-add-standard-dialog");
      await page.keyboard.press("Enter");
      await expect(dialog).toBeHidden();
      await expect(add).toBeFocused();
      await expect(custom.getByRole("link", { name: "Support chat CSAT", exact: true })).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: "Added Support chat CSAT." })).toBeAttached();
    });

    await test.step("an Admin's Add metric opens straight on Describe your own", async () => {
      const page = admin.page;
      const add = sections(page).custom.getByRole("button", { name: "Add metric", exact: true });
      await add.click();
      const dialog = page.getByRole("dialog", { name: "Add metric", exact: true });
      await expect(dialog.getByRole("radio", { name: "How many times?" })).toBeVisible();
      await expect(dialog.getByText("Pick the closest standard metric")).toHaveCount(0);
      await shot(page, "admin-add-metric-dialog");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(add).toBeFocused();
    });

    await test.step("Show archived adds the archived metrics under the rest; Hide archived takes them away", async () => {
      const page = admin.page;
      await sections(page).custom.getByRole("link", { name: "Support chat CSAT", exact: true }).click();
      await page.getByRole("button", { name: "Archive metric" }).click();
      await expect(page.getByRole("button", { name: "Restore metric" })).toBeVisible();
      await page.goto("/settings/metrics");
      const { custom } = sections(page);
      await expect(custom.getByRole("link", { name: "Support chat CSAT", exact: true })).toHaveCount(0);
      const show = custom.getByRole("link", { name: "Show archived", exact: true });
      await hydrated(show);
      await show.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\?show=archived$/);
      const archived = custom.getByRole("list", { name: "Archived metrics" });
      await expect(archived.getByRole("link", { name: "Support chat CSAT", exact: true })).toBeVisible();
      await expect(custom.getByRole("list", { name: "Custom metrics" })).toContainText("Conversion rate");
      const hide = custom.getByRole("link", { name: "Hide archived", exact: true });
      await expect(hide).toBeFocused();
      await shot(page, "admin-archived");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/settings\/metrics$/);
      await expect(archived).toHaveCount(0);
    });

    await test.step("a Member adds a Standard metric, and has no Add metric or Show archived", async () => {
      const page = member.page;
      await page.goto("/settings/metrics?show=archived");
      const { standard, custom } = sections(page);
      await expect(standard.getByRole("button")).toHaveCount(7);
      await expect(page.getByRole("button", { name: "Add metric", exact: true })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /archived/ })).toHaveCount(0);
      await expect(custom.getByRole("link", { name: "Support chat CSAT", exact: true })).toHaveCount(0);
      await shot(page, "member-active");
      await standard.getByRole("button", { name: "Add Task completion rate", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Task completion rate", exact: true });
      await dialog.getByRole("textbox", { name: "Which task?" }).fill("Checkout");
      await dialog.getByRole("button", { name: "Add metric", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(custom.getByRole("link", { name: "Checkout task completion rate", exact: true })).toBeVisible();
    });

    await test.step("a Member's popup lists all seven Standard metrics, and offers no Add 'X'", async () => {
      const page = member.page;
      const { composer, popup, standards } = await openMetricPopup(page);
      expect(
        await standards
          .getByRole("option")
          .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label"))),
      ).toEqual(SEVEN);
      await page.keyboard.type("Refund requests");
      await expect(popup.getByRole("option", { name: /Add “Refund requests”/ })).toHaveCount(0);
      await expect(popup.getByText(/An Admin can add it to the Metrics library\./)).toBeVisible();
      await shot(page, "member-popup");
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
      await expect(composer).toBeVisible();
      await composer.getByRole("button", { name: "Close dialog" }).click();
      await expect(composer).toBeHidden();
    });

    await test.step("an Admin's popup offers Add 'X' as well as the seven", async () => {
      const page = admin.page;
      const { popup, standards } = await openMetricPopup(page);
      await expect(standards.getByRole("option")).toHaveCount(7);
      await page.keyboard.type("Refund requests");
      await expect(popup.getByRole("option", { name: /Add “Refund requests”/ })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
    });

    await test.step("a Viewer reads both sections, with nothing to add", async () => {
      const page = viewer.page;
      await page.goto("/settings/metrics?show=archived");
      const { standard, custom } = sections(page);
      await expect(standard).toContainText("Retention rate");
      await expect(standard.getByRole("button")).toHaveCount(0);
      await expect(custom.getByRole("link", { name: "Conversion rate", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Add metric", exact: true })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /archived/ })).toHaveCount(0);
      await shot(page, "viewer-active");
    });

    await test.step("on a phone, each Standard metric's Add sits under its line", async () => {
      const page = member.page;
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/settings/metrics");
      const { standard } = sections(page);
      const line = standard.getByText("How many people answer 4 or 5 to “How satisfied are you?”");
      const add = standard.getByRole("button", { name: "Add CSAT", exact: true });
      await add.scrollIntoViewIfNeeded();
      const [lineBox, addBox] = [await line.boundingBox(), await add.boundingBox()];
      expect(addBox!.y).toBeGreaterThanOrEqual(lineBox!.y + lineBox!.height);
      await shot(page, "member-phone");
    });
  } finally {
    await workspace.close();
  }
});
