import { expect, test, type Page } from "./helpers/test";

import { hydrated, seedComment } from "./helpers/role-workspace";
import {
  button,
  commentBox,
  commentBy,
  expectReads,
  main,
  openRequest,
  people,
  priorityPicker,
  requestLink,
  settingsLink,
  teamWithRequests,
  TITLES,
} from "./workspace-roles-fixtures";
import { moreActionNames } from "./helpers/more-actions";

/**
 * #402 (#383 stories 57–60, 68–72): what a Viewer reads, changes and invites, as REQUIREMENTS.md §2 says and their own
 * screens show.
 */

const sidebar = (page: Page) => page.getByRole("complementary", { name: "Workspace sidebar" });

/** Writes a comment that @mentions `name`, picked from the comment box's picker by keyboard, and posts it. */
async function commentMentioning(page: Page, name: string, text: string) {
  const box = commentBox(page);
  await hydrated(box);
  await box.click();
  await box.pressSequentially(`@${name.slice(0, 3)}`);
  await expect(page.getByRole("listbox", { name: "People" }).getByRole("option")).toHaveText([new RegExp(`${name}$`)]);
  await page.keyboard.press("Enter");
  await box.pressSequentially(text);
  await expect(box).toHaveValue(`@${name} ${text}`);
  await button(page, "Post comment").click();
  await expect(page.getByRole("status").filter({ hasText: "Comment posted." })).toBeAttached();
}

test("a Viewer reads what a Member reads except Members, comments, and finds nothing else to change", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const team = await teamWithRequests(browser);
  try {
    const { page } = team.people.viewer;
    await seedComment(team.requests.admin, team.people.member, "A comment the Viewer can read.");

    await test.step("reads every Request, Impact and the Metrics library", async () => {
      await expectReads(page, team.orgId, TITLES);
      await openRequest(page, team.requests.admin, "Ada's request");
      await expect(commentBy(page, "Mina Member")).toContainText("A comment the Viewer can read.");
      await page.goto("/impact");
      await expect(page.getByRole("heading", { name: "Impact", level: 1 })).toBeVisible();
      await expect(page.getByRole("region", { name: /^Quarter note/ })).toBeVisible();
      await page.goto("/settings/metrics");
      await expect(page.getByRole("list", { name: "Custom metrics" })).toContainText("Conversion rate");
      await expect(button(page, "Add metric")).toHaveCount(0);
      await expect(page.getByRole("region", { name: "Standard metrics" })).toContainText("Retention rate");
      await expect(page.getByRole("region", { name: "Standard metrics" }).getByRole("button")).toHaveCount(0);
    });

    await test.step("files nothing", async () => {
      await page.goto("/");
      await expect(requestLink(page, "Ada's request")).toBeVisible();
      await expect(main(page).getByRole("link", { name: "New Request", exact: true })).toHaveCount(0);
      await page.goto("/intake");
      await expect(page.getByRole("heading", { name: "Requests", level: 1 })).toBeVisible();
      expect(new URL(page.url()).pathname).toBe("/");
    });

    await test.step("has only the comment box on a Request, even one they filed before becoming a Viewer", async () => {
      for (const [author, title] of [
        ["admin", "Ada's request"],
        ["member", "Mina's request"],
        ["viewer", "Vera's request"],
      ] as const) {
        await openRequest(page, team.requests[author], title);
        await expect(page.getByRole("main").locator('[data-detail-meta="stage"]')).toHaveAttribute(
          "data-status",
          "open",
        );
        // #718 (#660, #661): the bar says where the Request stands, never what a Viewer can't do. Vera's waits on a PRD.
        await expect(page.locator('[data-slot="page-strip"]')).toContainText(
          author === "viewer" ? "Needs a PRD or brief from Vera" : "Waiting for someone to pick it up",
        );
        await expect(main(page)).not.toContainText("You can comment but not change this Request.");
        expect(await moreActionNames(page)).toEqual(["Copy link", "Copy code"]);
        await expect(commentBox(page)).toBeVisible();
        await expect(priorityPicker(page)).toHaveCount(0);
        for (const name of [
          "Pick up",
          "Take this on",
          "Edit Request",
          "Delete Request",
          "Add reviewer",
          "Link a Request",
        ])
          await expect(button(page, name)).toHaveCount(0);
      }
    });

    // #661 (spec #660): a Viewer answers in the conversation, brings people in, and hears the replies.
    await test.step("comments with a mention, which reaches the Member and subscribes the Viewer", async () => {
      await openRequest(page, team.requests.member, "Mina's request");
      await expect(button(page, "Subscribe")).toBeVisible();
      await commentMentioning(page, "Mina Member", "is this the export on the invoices page?");
      await page.reload();
      await expect(commentBy(page, "Vera Viewer")).toContainText("is this the export on the invoices page?");
      await expect(button(page, "Unsubscribe")).toBeVisible();

      const member = team.people.member.page;
      await member.goto("/inbox");
      await expect(
        member
          .getByRole("region", { name: "For your information" })
          .locator("[data-inbox-item]")
          .filter({ hasText: "Vera Viewer mentioned you" })
          .filter({ hasText: "Mina's request" }),
      ).toBeVisible({ timeout: 30_000 });
    });

    await test.step("is subscribed by a first mention", async () => {
      const member = team.people.member.page;
      await openRequest(member, team.requests.admin, "Ada's request");
      await commentMentioning(member, "Vera Viewer", "you asked about this one");
      await openRequest(page, team.requests.admin, "Ada's request");
      await expect(button(page, "Unsubscribe")).toBeVisible();
    });

    await test.step("can't open Members, and invites no one", async () => {
      await page.goto("/settings/members");
      await expect(
        page.getByText("Members is for Admins and Members of this workspace.", { exact: true }),
      ).toBeVisible();
      await expect(people(page)).toHaveCount(0);
      await expect(button(page, "Invite people")).toHaveCount(0);
      for (const section of ["Members", "Billing"]) await expect(settingsLink(page, section)).toHaveCount(0);
      await page.getByRole("link", { name: "Back to Requests", exact: true }).click();
      await sidebar(page).getByRole("button", { name: "Account menu, Vera Viewer" }).click();
      await expect(page.getByRole("menuitem", { name: "Log out" })).toBeVisible();
      await expect(page.getByRole("menuitem", { name: /members/i })).toHaveCount(0);
    });
  } finally {
    await team.close();
  }
});
