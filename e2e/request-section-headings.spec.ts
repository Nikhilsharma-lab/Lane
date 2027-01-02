/**
 * #697 (R3): every section heading in the reading column is one size, weight and line height, on the Request page (h2)
 * and in the list's preview (h3), for each role. Before, "PRD or brief" and "No measurable impact" took the global heading
 * (larger, weight 600) and "Problem to solve" was a size smaller.
 */
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, seedComment, seedRoleRequest } from "./helpers/role-workspace";

const column = (page: Page) => page.getByRole("main").locator("[data-detail-main]");

/**
 * Each heading's name with its computed size, weight and line height. Found and measured in one call, so React can't
 * swap a section's placeholder for the section in between: a heading taken off the page has no computed style.
 */
const drawn = (column: Locator, tag: "h2" | "h3") =>
  column.evaluate(
    (root, tag) =>
      [...root.querySelectorAll(tag)].map((node) => {
        const { fontSize, fontWeight, lineHeight } = getComputedStyle(node);
        return { name: node.textContent?.trim() ?? "", fontSize, fontWeight, lineHeight };
      }),
    tag,
  );

async function oneStyle(column: Locator, tag: "h2" | "h3", names: string[]) {
  // The loaded column: the Activity stream is drawn only there, never by the skeleton (#721).
  await expect(column.getByRole("list", { name: "What happened and what was said" })).toBeVisible();
  const found = await drawn(column, tag);
  expect(found.map(({ name }) => name)).toEqual(expect.arrayContaining(names));
  const [first] = found;
  expect(first.fontWeight).toBe("500");
  for (const heading of found)
    expect(heading, `${heading.name} is drawn as ${first.name}`).toMatchObject({
      fontSize: first.fontSize,
      fontWeight: first.fontWeight,
      lineHeight: first.lineHeight,
    });
  return first;
}

test("the reading column's section headings are one size, weight and line height, on the page and in the preview (#697)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Section Headings");
  try {
    const { admin, member } = team.people;
    const unmeasured = await withE2EDatabase(async (sql) => {
      const [{ id }] = await sql<{ id: string }[]>`
        insert into requests ${sql({ org_id: team.orgId, title: "Fix the button label", description: "A copy change.", created_by: admin.id, no_measurable_impact_reason: "A copy change" })}
        returning id`;
      return id;
    });
    // The newest, so the list previews it on arrival. Open and measured with no PRD: "PRD or brief" asks for one.
    const measured = await seedRoleRequest(team.orgId, admin, "Checkout asks for the card again");
    await seedComment(measured, member, "Seen on iOS too.");
    // #721: Reviewers joins the brief while Open; Activity holds the stream and the comments.
    const sections = ["Problem to solve", "Goal", "PRD or brief", "Reviewers", "Activity"];

    for (const { page, name } of Object.values(team.people)) {
      await test.step(name, async () => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(`/requests/${measured}`);
        const onPage = await oneStyle(column(page), "h2", sections);

        await page.goto(`/requests/${unmeasured}`);
        expect(await oneStyle(column(page), "h2", ["Problem to solve", "No measurable impact"])).toEqual(onPage);

        await page.goto("/");
        const preview = page.getByRole("main").locator("[data-detail-peek] [data-detail-main]");
        await expect(
          preview.getByRole("heading", { level: 2, name: "Checkout asks for the card again" }),
        ).toBeVisible();
        expect(await oneStyle(preview, "h3", sections)).toEqual(onPage);
      });
    }
  } finally {
    await team.close();
  }
});
