import { expect, type Locator, type Page, type TestInfo } from "./helpers/test";
import { e2eDatabase } from "./helpers/cleanup";

/** The Triage layout's seeded list and its measures, shared by request-preview-beside-list.spec.ts and
 * request-preview-dock.spec.ts (#636, #720). */
export const ROW = '[data-request-grid] [role="row"][data-request-id]';
export const TITLES = [
  "Checkout button sits under the keyboard on narrow phone screens during payment",
  "Receipt emails show the wrong currency for customers outside Europe",
  "Pricing page loads slowly on the first visit from a search result",
  "Invoices need a PDF download for finance teams",
  "Onboarding checklist forgets the steps a person already finished",
  "Search results hide archived Projects without saying so",
];

type Box = { x: number; y: number; width: number; height: number };
export const right = (box: Box) => box.x + box.width;

export async function seed(orgId: string, userId: string) {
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
export async function besideList(page: Page, panel: Locator) {
  const panelBox = (await panel.boundingBox())!;
  for (const box of await page
    .locator(ROW)
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().toJSON() as Box)))
    expect(right(box), "a row reaches under the panel").toBeLessThanOrEqual(panelBox.x + 0.5);
}

export async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}

/** The preview's reading column: its body's width inside its padding and scrollbar. */
export const column = (preview: Locator) =>
  preview.locator("[data-detail-body]").evaluate((body) => {
    const style = getComputedStyle(body);
    return body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });

/** The list's own width: Lane's main area, whatever the sidebar takes. */
export const listWidth = (page: Page) =>
  page
    .locator('[data-slot="requests-workspace"]')
    .filter({ visible: true })
    .evaluate((element) => element.getBoundingClientRect().width);
