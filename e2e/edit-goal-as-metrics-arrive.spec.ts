import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";

import { cleanupTestWorkspace, e2eDatabase } from "./helpers/cleanup";
import { seedConversionStarter } from "./helpers/metric-definitions";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { runningActionManifestPath } from "./helpers/server-action-identity";

// The Edit form reads the Metrics library after it opens, and shows an older goal (v2–v4) as the library's
// definitions once the library answers (#198). Typing in Current value before that answer was thrown away when it
// landed: the field was removed when the library had no such metric, and its text rewritten when it had. Here the
// library's read is held until the person has typed, so the answer lands mid-typing every run.

const GOAL = {
  kind: "measurement",
  version: 4,
  primary: { key: "conversion", name: "", unit: "percent", current: 62, target: 80, noBaseline: false, check: "" },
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

async function seedRequest(orgId: string, userId: string, { starter }: { starter: boolean }) {
  const sql = e2eDatabase();
  try {
    const id = randomUUID();
    if (starter) await seedConversionStarter(sql, orgId);
    await sql`INSERT INTO requests ${sql({
      id,
      org_id: orgId,
      title: "Checkout loses entered details",
      description: "Customers lose the payment details they entered after a recoverable checkout error.",
      created_by: userId,
      classification: "problem",
      expected_impact: sql.json(GOAL),
    })}`;
    return id;
  } finally {
    await sql.end();
  }
}

/** Holds the Edit form's read of the Metrics library until `release` is called. */
async function holdLibrary(page: Page, requestId: string) {
  const manifest: { node: Record<string, { filename?: string; exportedName?: string }> } = JSON.parse(
    await readFile(runningActionManifestPath(), "utf8"),
  );
  const [listId] =
    Object.entries(manifest.node).find(
      ([, item]) =>
        item.filename === "src/app/(app)/intake/metric-actions.ts" && item.exportedName === "listPredictionMetrics",
    ) ?? [];
  expect(listId).toBeTruthy();
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let asked = 0;
  await page.route(`**/requests/${requestId}**`, async (route) => {
    if (route.request().method() !== "POST" || route.request().headers()["next-action"] !== listId)
      return route.fallback();
    asked++;
    const response = await route.fetch();
    await released;
    await route.fulfill({ response });
  });
  return {
    asked: () => asked,
    /** Lets the library's answer through, and resolves once the form has it (the metric popup counts it). */
    async land() {
      release();
      const editor = page.getByRole("dialog", { name: "Edit Request", exact: true });
      await editor.getByRole("combobox", { name: "Metric", exact: true }).click();
      const popup = page.getByRole("dialog", { name: "Choose a metric", exact: true });
      await expect(popup.getByText(/^\d+ in the Metrics library$/)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
    },
  };
}

async function openEditor(page: Page, requestId: string) {
  await page.goto(`/requests/${requestId}`);
  await page.locator('[data-slot="page-strip"]').getByRole("button", { name: "Edit Request", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit Request", exact: true });
  await expect(editor.getByRole("textbox", { name: "Request title" })).toBeVisible({ timeout: 20_000 });
  return editor;
}

for (const { starter, case: name } of [
  { starter: false, case: "a metric the library doesn’t have" },
  { starter: true, case: "a metric the library has" },
]) {
  test(`Current value keeps what the person typed when the Metrics library arrives: ${name}`, async ({ page }) => {
    test.setTimeout(180_000);
    let user: TestUser | undefined;
    try {
      user = await createTestUser("edit-goal-metrics-arrive");
      await page.setViewportSize({ width: 1440, height: 900 });
      const orgId = await provisionAndSignIn(page, user, {
        name: "Goal Editor",
        workspaceName: "Goal as metrics arrive",
      });
      const id = await seedRequest(orgId, user.id, { starter });
      const library = await holdLibrary(page, id);
      const editor = await openEditor(page, id);
      const current = editor.getByRole("spinbutton", { name: "Current value", exact: true });
      await expect(current).toHaveValue("62");
      await expect.poll(library.asked, { message: "the form asked for the library, and it is held" }).toBe(1);

      // Halfway through typing 1.5: the field holds "1." when the library's answer lands.
      await current.fill("");
      await current.pressSequentially("1.");
      await library.land();
      await expect(current).toBeVisible();
      await current.focus();
      await current.press("End");
      await current.pressSequentially("5");
      await expect(current).toHaveValue("1.5");

      const save = editor.getByRole("button", { name: "Save changes", exact: true });
      await save.click();
      await expect(editor).toBeHidden();
      await expect(page.getByRole("region", { name: /^Messages/ })).toContainText("Changes saved", { timeout: 20_000 });
      const sql = e2eDatabase();
      try {
        const [row] = await sql<{ current: number }[]>`
          SELECT (expected_impact->'primary'->>'current')::float AS current FROM requests WHERE id = ${id}`;
        expect(row.current).toBe(1.5);
      } finally {
        await sql.end();
      }
    } finally {
      if (user)
        try {
          await cleanupTestWorkspace(user.id);
        } finally {
          await deleteTestUser(user.id);
        }
    }
  });
}
