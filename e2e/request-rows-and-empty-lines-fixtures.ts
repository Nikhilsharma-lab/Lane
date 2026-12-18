import { expect, type Page, type TestInfo } from "@playwright/test";
import { e2eDatabase } from "./helpers/cleanup";

export const SCHEMES = ["light", "dark"] as const;
// The one on screen: just after a load its streamed copy can still be in the page, hidden.
export const row = (page: Page, id: string) =>
  page.locator(`[data-request-grid] [data-request-id="${id}"]`).filter({ visible: true });

async function withDatabase<T>(run: (sql: ReturnType<typeof e2eDatabase>) => Promise<T>) {
  const sql = e2eDatabase();
  try {
    return await run(sql);
  } finally {
    await sql.end();
  }
}

type Seeded = {
  project: string;
  emptyProject: string;
  open: string;
  done: string;
  inProgress: string;
  needsPrd: string;
};

export async function seed(orgId: string, userId: string): Promise<Seeded> {
  return withDatabase(async (sql) => {
    const [{ id: project }] =
      await sql`INSERT INTO projects (org_id, name, created_by) VALUES (${orgId}, 'Checkout and billing redesign', ${userId}) RETURNING id`;
    const [{ id: emptyProject }] =
      await sql`INSERT INTO projects (org_id, name, created_by) VALUES (${orgId}, 'Onboarding emails', ${userId}) RETURNING id`;
    const labels = [];
    for (const [name, colour] of [
      ["Customer reported through the support inbox", "red"],
      ["Accessibility", "blue"],
      ["Mobile web", "green"],
    ])
      labels.push(
        (
          await sql`INSERT INTO workspace_labels (org_id, name, colour, created_by) VALUES (${orgId}, ${name}, ${colour}, ${userId}) RETURNING id`
        )[0].id as string,
      );
    const insert = async (title: string, values: Record<string, unknown>) =>
      (
        await sql`
      INSERT INTO requests ${sql({ org_id: orgId, title, description: "Seeded for the rows check.", created_by: userId, ...values })} RETURNING id`
      )[0].id as string;
    const open = await insert("Checkout button sits under the keyboard on narrow phone screens", {
      project_id: project,
      label_keys: labels,
      assigned_to: userId,
    });
    const done = await insert("Receipt emails show the wrong currency", {
      status: "done",
      priority: "high",
      picked_up_at: new Date(),
      done_at: new Date(),
      assigned_to: userId,
    });
    const inProgress = await insert("Pricing page loads slowly", {
      status: "in_progress",
      priority: "medium",
      picked_up_at: new Date(),
      assigned_to: userId,
    });
    // A measured goal and no PRD: the row shows "Needs a PRD or brief" (#534).
    const needsPrd = await insert("Invoices download as PDF only", {
      expected_impact: sql.json({
        kind: "measurement",
        version: 4,
        primary: {
          key: "conversion",
          name: "",
          unit: "percent",
          current: 62,
          target: 80,
          noBaseline: false,
          check: "",
        },
        measurement: {
          audience: "all",
          audienceName: "",
          platform: "all",
          platformName: "",
          windowDays: 30,
          exactDates: false,
          startDate: "",
          endDate: "",
        },
        guardrails: [],
      }),
    });
    return { project, emptyProject, open, done, inProgress, needsPrd };
  });
}

export async function scheme(page: Page, colorScheme: (typeof SCHEMES)[number]) {
  await page.emulateMedia({ colorScheme });
  if (colorScheme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
  else await expect(page.locator("html")).not.toHaveClass(/dark/);
}

/** For the PR's check page: kept in the test's output folder. */
export async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}
