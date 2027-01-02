/**
 * #719 (#692, spec #715): written prose in the reading column stops at Lane's measure (`--lane-prose-width`, 62ch),
 * aligned left, while the title and the Goal's numbers keep the column's width. At 1440 the Request page's column is
 * 720px: a Problem paragraph holds no more than about 87 characters a line (the spec measured 82 to 96 over 19 full
 * lines of Geist at 14px). The preview's narrower column is under the measure, so nothing changes there.
 */
import type { Locator } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";

// A title long enough to wrap, so its box shows the width it may take.
const TITLE =
  "Saved cards vanish at checkout for returning customers on every platform, so they retype a sixteen digit number " +
  "and many give up before paying";
const PROBLEM =
  "Returning customers give up when checkout asks for their card again, even though they saved it on their last " +
  "visit. Support hears about it every week, and the payments team sees the same shoppers start and abandon the " +
  "form several times in a row before they leave. The saved card is still on file, so the form should offer it " +
  "first, with the last four digits and the expiry date, and ask for the security code only. Nobody should have to " +
  "type a sixteen digit number on a phone to pay for something they bought from us last month.";

/** The widest line of the element's text, in characters, with the element's and its column's widths. */
const lines = (words: Locator) =>
  words.evaluate((node) => {
    const rows = new Map<number, number>();
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let text = walker.nextNode(); text; text = walker.nextNode())
      for (let at = 0; at < (text.textContent ?? "").length; at++) {
        range.setStart(text, at);
        range.setEnd(text, at + 1);
        const box = range.getClientRects()[0];
        if (!box) continue;
        const top = Math.round(box.top);
        rows.set(top, (rows.get(top) ?? 0) + 1);
      }
    const counts = [...rows.values()];
    const column = node.closest("[data-detail-main]")!.getBoundingClientRect().width;
    return { counts, width: node.getBoundingClientRect().width, column };
  });

test("written prose stops at the measure on the page; the title and the Goal keep the column's width (#719)", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const team = await createRoleWorkspace(browser, "Prose Measure", ["admin"]);
  try {
    const { page } = team.people.admin;
    const id = await seedRoleRequest(team.orgId, team.people.admin, TITLE);
    await withE2EDatabase((sql) => sql`update requests set description = ${PROBLEM} where id = ${id}`);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/requests/${id}`);
    const main = page.getByRole("main");
    const problem = main.locator("#problem").getByText(PROBLEM.slice(0, 60));
    await expect(problem).toBeVisible();
    const measured = await lines(problem);
    expect(measured.column, "the page's column is 720px").toBeGreaterThan(700);
    expect(measured.width, "the paragraph stops at the measure (62ch, about 575px)").toBeLessThan(600);
    // Every full line (all but the last) holds about 87 characters, never the column's ~110.
    const full = measured.counts.slice(0, -1);
    expect(full.length).toBeGreaterThan(3);
    for (const count of full) expect(count, `a line of ${count} characters`).toBeLessThanOrEqual(96);

    // The title and the Goal's box run the column's width.
    const title = (await page.locator("#request-title").boundingBox())!;
    expect(title.width, "the title runs the column").toBeGreaterThan(700);
    const goal = (await main.getByRole("region", { name: "Goal", exact: true }).boundingBox())!;
    expect(goal.width, "the Goal runs the column").toBeGreaterThan(700);

    // The list's preview: its column is under the measure, so the paragraph takes the column's width as before.
    await page.goto("/");
    const preview = main.locator("[data-detail-peek]");
    await expect(preview.getByRole("heading", { level: 2, name: TITLE })).toBeVisible();
    const inPreview = await lines(preview.locator("#problem").getByText(PROBLEM.slice(0, 60)));
    expect(inPreview.column, "the preview's column is under the measure").toBeLessThan(575);
    // The text's box is as wide as its widest line: within a few characters of the column, so it wraps at the column.
    expect(inPreview.column - inPreview.width, "the paragraph wraps at the preview's column").toBeLessThan(40);
  } finally {
    await team.close();
  }
});
