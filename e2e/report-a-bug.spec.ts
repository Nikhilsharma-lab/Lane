import { expect, test, type Page } from "./helpers/test";
import { createRoleWorkspace, hydrated } from "./helpers/role-workspace";

/**
 * #637 (spec #631, #599, #606): Report a bug, text only. The row sits in the sidebar's foot for every role while Bug
 * reports are on, and isn't there at all while they are off. The popup opens with the note focused, sends with
 * ⌘/Ctrl+Enter, keeps the text and says why when sending fails, and asks before a stray close drops what was typed.
 *
 * The app's switch decides which half runs: `LANE_BUG_REPORTS=1 LANE_GITHUB_ISSUES_TOKEN=made-up` in front of the
 * command for the "on" half, nothing for the "off" half. The "on" half runs only on a local database, where reports
 * file through the stand-in (src/lib/github-issues.ts) and nothing reaches GitHub.
 */
const ON = process.env.LANE_BUG_REPORTS === "1";
const LOCAL = process.env.LANE_E2E_LOCAL_DATABASE === "1";
const DISCARD = "Discard what you typed?";

const sidebar = (page: Page) => page.locator("#lane-sidebar");
const row = (page: Page) => sidebar(page).getByRole("button", { name: /^Report a bug/ });
const popup = (page: Page) => page.getByRole("dialog", { name: "Report a bug", exact: true });
const note = (page: Page) => popup(page).getByRole("textbox", { name: "What went wrong?" });

async function openPopup(page: Page) {
  await hydrated(row(page));
  await row(page).click();
  await expect(popup(page)).toBeVisible();
  await expect(note(page)).toBeFocused();
}

test.describe("Report a bug, switched on", () => {
  test.skip(!ON || !LOCAL, "needs LANE_BUG_REPORTS=1 and a local database, so the stand-in files the reports");

  test("every role has the row, and the popup sends, fails, and guards what was typed", async ({ browser }) => {
    test.setTimeout(240_000);
    const team = await createRoleWorkspace(browser, "Bug Harbour");
    try {
      for (const { page } of Object.values(team.people)) {
        await page.goto("/");
        await expect(row(page)).toBeVisible();
        await expect(row(page)).toContainText("Beta");
      }

      const { page, name, email } = team.people.member;
      await openPopup(page);
      const sent = popup(page).getByRole("region", { name: "Sent with your report" });
      for (const [label, value] of [
        ["Page", "/"],
        ["Workspace", "Bug Harbour"],
        ["Name", name],
        ["Email", email],
        ["Lane build", "local"],
      ])
        await expect(
          sent.locator("div", { has: page.locator("dt").getByText(label, { exact: true }) }).locator("dd"),
        ).toHaveText(value);
      await expect(note(page)).toHaveAccessibleDescription(
        "What you did, what you expected, and what happened instead.",
      );

      // ⌘/Ctrl+Enter sends through the stand-in: the popup closes, the toast thanks, and focus is back on the row.
      await note(page).fill("The Requests list went blank after I switched workspace.");
      await page.keyboard.press("ControlOrMeta+Enter");
      await expect(page.getByText("Report sent. Thanks for telling us.")).toBeVisible();
      await expect(popup(page)).toHaveCount(0);
      await expect(row(page)).toBeFocused();

      // The stand-in's failure keeps the text, shows the Alert, and Send report becomes Try again.
      await openPopup(page);
      await expect(note(page)).toHaveValue("");
      const failing = "Saving a view did nothing. Please make the stand-in fail.";
      await note(page).fill(failing);
      await popup(page).getByRole("button", { name: "Send report" }).click();
      await expect(popup(page).getByRole("alert")).toContainText("Couldn’t send your report.");
      await expect(popup(page).getByRole("link", { name: "uselaneapp@gmail.com" })).toHaveAttribute(
        "href",
        "mailto:uselaneapp@gmail.com",
      );
      await expect(note(page)).toHaveValue(failing);
      await expect(popup(page).getByRole("button", { name: "Try again" })).toBeVisible();

      // A stray close with text asks first; Keep editing keeps it.
      await page.keyboard.press("Escape");
      const prompt = page.getByRole("dialog", { name: DISCARD, exact: true });
      await expect(prompt).toBeVisible();
      await prompt.getByRole("button", { name: "Keep editing", exact: true }).click();
      await expect(prompt).toHaveCount(0);
      await expect(note(page)).toHaveValue(failing);

      // Cancel discards on purpose, without asking.
      await popup(page).getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(prompt).toHaveCount(0);
      await expect(popup(page)).toHaveCount(0);
      await expect(row(page)).toBeFocused();

      // An empty note says what to do and sends nothing.
      await openPopup(page);
      await popup(page).getByRole("button", { name: "Send report" }).click();
      await expect(note(page)).toHaveAccessibleDescription(/Say what went wrong before sending\./);
      await expect(note(page)).toBeFocused();
    } finally {
      await team.close();
    }
  });

  test("on a phone the row is at the foot of the sidebar's drawer, and opens the popup as a sheet", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const team = await createRoleWorkspace(browser, "Bug Phone", ["admin", "viewer"]);
    try {
      const { page } = team.people.viewer;
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const expand = page.getByRole("main").getByRole("button", { name: "Expand sidebar" });
      await hydrated(expand);
      await expand.click();
      await expect(sidebar(page)).toHaveAttribute("data-peeking", "true");
      await expect(row(page)).toBeInViewport();
      // The foot sits below the scrolling list: nothing in the list is under it.
      const foot = (await row(page).boundingBox())!;
      const projects = (await sidebar(page).getByRole("group", { name: "Projects" }).boundingBox())!;
      expect(foot.y).toBeGreaterThanOrEqual(projects.y);
      await row(page).click();
      await expect(popup(page)).toBeVisible();
      await expect(note(page)).toBeFocused();
    } finally {
      await team.close();
    }
  });
});

test.describe("Report a bug, switched off", () => {
  test.skip(ON, "runs while LANE_BUG_REPORTS is off, the default");

  test("no role has the row", async ({ browser }) => {
    test.setTimeout(180_000);
    const team = await createRoleWorkspace(browser, "Quiet Harbour");
    try {
      for (const { page } of Object.values(team.people)) {
        await page.goto("/");
        await expect(sidebar(page).getByRole("heading", { name: "Quiet Harbour" })).toBeVisible();
        await expect(page.getByRole("button", { name: /Report a bug/ })).toHaveCount(0);
      }
    } finally {
      await team.close();
    }
  });
});
