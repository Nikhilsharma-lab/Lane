import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { cleanupTestWorkspace, e2eDatabase, getTestWorkspaceId } from "./helpers/cleanup";
import { provisionAndSignIn } from "./helpers/auth";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";

// East of UTC, so the pickup's day here is the day after its UTC day.
export const ZONE = "Asia/Kolkata";

const DISCARD = "Discard what you typed?";
export const WARNING = "Once you record the release, you can’t reopen this Request.";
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

export const dayIn = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
export const shownDay = (at: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, day: "numeric", month: "short", year: "numeric" }).format(at);
export const discardPrompt = (page: Page) => page.getByRole("dialog", { name: DISCARD, exact: true });
export const popup = (page: Page, title: string) => page.getByRole("dialog", { name: title, exact: true });

export async function seedRequest(
  userId: string,
  title: string,
  more: { status: "open" | "done"; pickedUpAt?: string; doneAt?: string },
) {
  const orgId = await getTestWorkspaceId(userId);
  const sql = e2eDatabase();
  const id = randomUUID();
  try {
    await sql`
      INSERT INTO requests (id, org_id, title, description, status, created_by, assigned_to, expected_impact, prd_url, created_at, picked_up_at, done_at)
      VALUES (${id}, ${orgId}, ${title}, 'Returning customers give up when checkout asks for their card again.', ${more.status}, ${userId},
        ${more.status === "open" ? null : userId}, ${sql.json(GOAL)}, 'https://docs.example.test/prd', ${new Date(Date.now() - 10 * 86_400_000).toISOString()},
        ${more.pickedUpAt ?? null}, ${more.doneAt ?? null})
    `;
    return id;
  } finally {
    await sql.end();
  }
}

export async function withWorkspace(page: Page, label: string, run: (user: TestUser) => Promise<void>) {
  const user = await createTestUser(label);
  try {
    await provisionAndSignIn(page, user, { name: "Popup Tester", workspaceName: `#277 ${label}` });
    await run(user);
  } finally {
    // A recorded release or a closed Request can never be deleted (both are immutable), so that workspace stays in
    // the test database; its person's sessions and sign-in methods go either way.
    await cleanupTestWorkspace(user.id)
      .catch((error: unknown) => {
        if (!/^(Release history|Closed Request) is immutable$/.test(String((error as { message?: string }).message)))
          throw error;
      })
      .finally(() => deleteTestUser(user.id));
  }
}

export async function openRequest(page: Page, id: string) {
  await page.goto(`/requests/${id}`);
  await expect(page.locator("#request-title")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-slot="request-workspace-keyboard"][data-ready="true"]')).toHaveCount(1);
  await expect(page.locator("html[data-popup-behaviour=ready]")).toHaveCount(1, { timeout: 30_000 });
  if (page.viewportSize()!.width < 640)
    await expect(page.locator("html[data-popup-sheet=ready]")).toHaveCount(1, { timeout: 30_000 });
}

export async function blurToPage(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
}

export const box = (locator: Locator) =>
  locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: innerWidth,
      height: innerHeight,
    };
  });

/** Opens the release date's calendar, walks to its earliest and latest days by keyboard, and closes it with Escape. */
export async function pickerBounds(page: Page, dialog: Locator) {
  await dialog.getByRole("button", { name: "Release date", exact: true }).click();
  const calendar = dialog.getByRole("dialog", { name: "Release date calendar", exact: true });
  await expect(calendar).toBeVisible();
  const focusedDay = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.date ?? null);
  await expect.poll(focusedDay).not.toBeNull();
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath(`release-calendar-${page.viewportSize()!.width}.png`) });
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowLeft");
  const earliest = await focusedDay();
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
  const latest = await focusedDay();
  return { calendar, earliest, latest };
}
