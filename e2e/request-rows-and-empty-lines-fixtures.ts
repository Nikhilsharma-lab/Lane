import { randomUUID } from "node:crypto";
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

/** A measured Goal. An Open Request with one and no PRD shows "Needs a PRD or brief" (#534). */
export const MEASURED_GOAL = {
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
};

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
    const needsPrd = await insert("Invoices download as PDF only", { expected_impact: sql.json(MEASURED_GOAL) });
    return { project, emptyProject, open, done, inProgress, needsPrd };
  });
}

// Release history is immutable, so a released Request outlives its workspace's delete. The due tag's row is seeded
// only on a local lane_test_* database, where the spec deletes it past that guard (never on Lane Staging).
export const LOCAL_DATABASE = process.env.LANE_E2E_LOCAL_DATABASE === "1";

/** 170 characters: longer than two lines of a Triage row at any width. */
export const LONG_TITLE =
  "Invoices sent from the billing settings page show last month's totals until the page is reloaded twice, and the PDF that goes out with them keeps showing the old tax rate";

/**
 * #696: two rows whose meta line holds more than fits beside the preview. A Request in the Project with a follow-up
 * (Project, "1 follow-up") and that follow-up, Open with a measured Goal and no PRD (Project, "Follow-up of LAN-n",
 * "Needs a PRD or brief"). On a local database the first is Measuring with its result due in two days ("Due in 2 days").
 */
export async function seedCrowdedRows(orgId: string, userId: string, project: string) {
  const sql = e2eDatabase();
  try {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const fact = {
      exposureDate: day(-28),
      audience: "All shoppers",
      evidence: "Rollout log",
      dueDate: day(2),
      startDate: day(-28),
      windowKind: "relative",
    };
    const event = {
      operationId: randomUUID(),
      fingerprint: "0".repeat(64),
      actorId: userId,
      at: new Date().toISOString(),
      input: { kind: "release" },
      previousRelease: null,
      release: fact,
      previousOwnerId: userId,
      ownerId: userId,
      revision: 1,
    };
    const base = { org_id: orgId, description: "Seeded for the rows check.", created_by: userId, project_id: project };
    const [{ id: original }] = await sql`
      INSERT INTO requests ${sql({ ...base, title: "Saved cards vanish after the app updates", status: "done", picked_up_at: new Date(), done_at: new Date(), assigned_to: userId })} RETURNING id`;
    if (LOCAL_DATABASE)
      await sql`UPDATE requests SET release_state = ${sql.json({ version: 1, ownerId: userId, release: fact, history: [event] })} WHERE id = ${original}`;
    const [{ id: followUp }] = await sql`
      INSERT INTO requests ${sql({ ...base, title: "Saved cards still vanish on tablets", follow_up_of: original, expected_impact: sql.json(MEASURED_GOAL) })} RETURNING id`;
    // Spec #715: the map's 170-character edge case, Open and with nobody assigned.
    const [{ id: long }] = await sql`
      INSERT INTO requests ${sql({ ...base, title: LONG_TITLE })} RETURNING id`;
    return { original: original as string, followUp: followUp as string, long: long as string };
  } finally {
    await sql.end();
  }
}

/** Deletes the released Request past its guard, so the workspace can go. A local database only. */
export async function dropReleasedRequest(id: string) {
  const sql = e2eDatabase();
  try {
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      // With the guards off nothing cascades, so its follow-up is unlinked and left for the workspace's delete.
      await tx`UPDATE requests SET follow_up_of = NULL WHERE follow_up_of = ${id}`;
      await tx`DELETE FROM requests WHERE id = ${id}`;
    });
  } finally {
    await sql.end();
  }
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
