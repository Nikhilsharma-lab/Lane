import { expect, test } from "./helpers/test";

import { testEmail } from "./helpers/fixtures";
import {
  button,
  comment,
  commentBy,
  expectReads,
  invitations,
  main,
  openInvite,
  openMembers,
  openRequest,
  people,
  pickPriority,
  priorityPicker,
  roleOf,
  settingsLink,
  teamWithRequests,
  TITLES,
} from "./workspace-roles-fixtures";
import { moreActionNames } from "./helpers/more-actions";

/**
 * #402 (#383 stories 57–60, 68–72): what an Admin, a Member and a Viewer read, change and invite, as
 * REQUIREMENTS.md §2 says and their own screens show; then the same writes sent straight to the server, where only
 * the role stands in their way.
 */

test("an Admin reads everything, changes others' Requests, and invites people and changes their roles", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const team = await teamWithRequests(browser);
  try {
    const { page } = team.people.admin;
    await expectReads(page, team.orgId, TITLES);

    await test.step("changes another person's Request", async () => {
      await openRequest(page, team.requests.member, "Mina's request");
      await comment(page, "From the Admin.");
      await expect(commentBy(page, "Ada Admin")).toContainText("From the Admin.");
      await pickPriority(page, "High");
      await expect(priorityPicker(page)).toHaveAccessibleName("Priority: High");
      expect(await moreActionNames(page)).toEqual(expect.arrayContaining(["Edit Request", "Delete Request"]));
      await button(page, "Pick up").click();
      await expect(
        main(page)
          .locator('[data-slot="request-lifecycle-actions"]:visible')
          .getByRole("button", { name: "Mark Done", exact: true }),
      ).toBeEnabled();
      await page.reload();
      await expect(
        main(page)
          .locator('[data-slot="request-lifecycle-actions"]:visible')
          .getByRole("button", { name: "Mark Done", exact: true }),
      ).toBeVisible();
      await expect(main(page).locator('[data-detail-meta="stage"]')).toHaveAttribute("data-status", "in_progress");
      await expect(commentBy(page, "Ada Admin")).toContainText("From the Admin.");
    });

    await test.step("sees everyone, changes a role, and invites", async () => {
      await openMembers(page);
      await expect(people(page).getByRole("listitem")).toHaveCount(3);
      for (const { name } of [team.people.member, team.people.viewer])
        await expect(people(page).getByRole("button", { name: `Remove ${name}`, exact: true })).toBeVisible();
      await expect(roleOf(page, "Ada Admin", "Admin")).toBeDisabled();

      await roleOf(page, "Mina Member", "Member").click();
      await page.getByRole("option", { name: /^Viewer/ }).click();
      await expect(roleOf(page, "Mina Member", "Viewer")).toBeVisible();

      const invited = testEmail("invited-by-admin");
      const dialog = await openInvite(page, invited, "Viewer");
      await dialog.getByRole("button", { name: "Send invitation", exact: true }).click();
      await expect(
        page.getByRole("status").filter({ hasText: `Invitation sent to ${invited} as a Viewer.` }),
      ).toBeVisible();
      await expect(invitations(page)).toContainText(invited);
      await page.reload();
      await expect(invitations(page)).toContainText(invited);
      await expect(roleOf(page, "Mina Member", "Viewer")).toBeVisible();
    });

    await test.step("opens the Admin's sections of Settings", async () => {
      for (const section of ["Members", "Metrics", "Slack", "Billing"])
        await expect(settingsLink(page, section)).toBeVisible();
    });
  } finally {
    await team.close();
  }
});

test("a Member reads everything and works on Requests, and invites no one", async ({ browser }) => {
  test.setTimeout(240_000);
  const team = await teamWithRequests(browser);
  try {
    const { page } = team.people.member;
    await expectReads(page, team.orgId, TITLES);
    await expect(main(page).getByRole("link", { name: "New Request", exact: true }).first()).toBeVisible();

    await test.step("comments on and picks up another person's Request, and edits only their own", async () => {
      await openRequest(page, team.requests.admin, "Ada's request");
      await comment(page, "From the Member.");
      await expect(commentBy(page, "Mina Member")).toContainText("From the Member.");
      await expect(priorityPicker(page)).toHaveCount(0);
      expect(await moreActionNames(page)).not.toContain("Edit Request");
      expect(await moreActionNames(page)).not.toContain("Delete Request");
      await button(page, "Pick up").click();
      await expect(
        main(page)
          .locator('[data-slot="request-lifecycle-actions"]:visible')
          .getByRole("button", { name: "Mark Done", exact: true }),
      ).toBeEnabled();

      await openRequest(page, team.requests.member, "Mina's request");
      expect(await moreActionNames(page)).toContain("Edit Request");
      await pickPriority(page, "Low");
      await expect(priorityPicker(page)).toHaveAccessibleName("Priority: Low");
    });

    await test.step("an Admin sees it", async () => {
      const admin = team.people.admin.page;
      await openRequest(admin, team.requests.admin, "Ada's request");
      await expect(main(admin).locator('[data-detail-meta="stage"]')).toHaveAttribute("data-status", "in_progress");
      await expect(commentBy(admin, "Mina Member")).toContainText("From the Member.");
    });

    await test.step("sees everyone and their roles, with nothing to invite, change or remove", async () => {
      await openMembers(page);
      await expect(people(page).getByRole("listitem")).toHaveCount(3);
      await expect(button(page, "Invite people")).toHaveCount(0);
      await expect(people(page).getByRole("combobox")).toHaveCount(0);
      await expect(people(page).getByRole("button")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Pending invitations" })).toHaveCount(0);
      await expect(settingsLink(page, "Billing")).toHaveCount(0);
    });

    await test.step("adds Standard metrics to the Metrics library, and creates none of their own (2026-12-12)", async () => {
      await page.goto("/settings/metrics");
      await expect(button(page, "Add Conversion rate")).toBeVisible();
      await expect(button(page, "Add metric")).toHaveCount(0);
    });
  } finally {
    await team.close();
  }
});
