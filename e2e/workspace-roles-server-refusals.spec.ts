import { expect, test, type Page } from "./helpers/test";

import { captureAction, sendAs, type ActionAnswer, type CapturedAction } from "./helpers/captured-action";
import { withE2EDatabase } from "./helpers/database";
import { testEmail } from "./helpers/fixtures";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { addTestMember } from "./helpers/workspaces";
import {
  button,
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
  sendComment,
  teamWithRequests,
  TITLES,
} from "./workspace-roles-fixtures";
import { chooseMoreAction } from "./helpers/more-actions";

/**
 * #402 (#383 stories 57–60, 68–72): what an Admin, a Member and a Viewer read, change and invite, as
 * REQUIREMENTS.md §2 says and their own screens show; then the same writes sent straight to the server, where only
 * the role stands in their way.
 */

const VIEWER_REFUSED =
  "You’re a Viewer in this workspace, so you can read and comment but can’t change anything. Ask an Admin if you need to.";

test("writes a role may not make are refused by the server itself, and change nothing", async ({ browser }) => {
  test.setTimeout(420_000);
  const team = await teamWithRequests(browser);
  // #663: the person whose role is changed and who is removed, a second Viewer, so no one acts on themselves.
  const target = await createTestUser("role-target");
  try {
    await addTestMember(team.orgId, target.id, "viewer");
    await withE2EDatabase((sql) => sql`update profiles set full_name = 'Tara Viewer' where id = ${target.id}`);
    const { admin, member, viewer } = team.people;
    const { page } = admin;
    const invited = testEmail("invited-directly");
    const adas = team.requests.admin;

    // Each write is the Admin's own screen's, kept back. The last steps send the same ones as the Admin, and they work.
    const onRequest = async (id: string, title: string, marker: string, act: () => Promise<void>) => {
      await openRequest(page, id, title);
      await page.waitForLoadState("networkidle");
      return captureAction(page, marker, act);
    };
    const writes = {
      comment: await onRequest(adas, "Ada's request", "Sent straight to the server.", () =>
        sendComment(page, "Sent straight to the server."),
      ),
      priority: await onRequest(adas, "Ada's request", '"urgent"', () => pickPriority(page, "Urgent")),
      pickUp: await onRequest(adas, "Ada's request", adas, () => button(page, "Pick up").click()),
      delete: await onRequest(team.requests.member, "Mina's request", team.requests.member, async () => {
        await chooseMoreAction(page, "Delete Request");
        await page
          .getByRole("dialog", { name: "Delete this Request?" })
          .getByRole("button", { name: "Delete Request", exact: true })
          .click();
      }),
      invite: await (async () => {
        await openMembers(page);
        return captureAction(page, invited, async () => {
          const dialog = await openInvite(page, invited, "Viewer");
          await dialog.getByRole("button", { name: "Send invitation", exact: true }).click();
        });
      })(),
      changeRole: await (async () => {
        await openMembers(page);
        return captureAction(page, target.id, async () => {
          await roleOf(page, "Tara Viewer", "Viewer").click();
          await page.getByRole("option", { name: /^Admin/ }).click();
        });
      })(),
      remove: await (async () => {
        await openMembers(page);
        return captureAction(page, target.id, async () => {
          await people(page).getByRole("button", { name: "Remove Tara Viewer", exact: true }).click();
          await page
            .getByRole("dialog", { name: "Remove Tara Viewer?" })
            .getByRole("button", { name: "Remove Tara", exact: true })
            .click();
        });
      })(),
    } satisfies Record<string, CapturedAction>;

    const refused = async (who: Page, expected: Partial<Record<keyof typeof writes, ActionAnswer>>) => {
      for (const [name, answer] of Object.entries(expected) as [keyof typeof writes, ActionAnswer][])
        expect(await sendAs(who, writes[name]), name).toEqual(answer);
    };
    const notAnAdmin = {
      invite: { error: "Only Admins can invite people to this workspace." },
      changeRole: { error: "Only Admins can change people’s roles." },
      remove: { ok: false, code: "YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER" },
    };

    await test.step("a Member", () =>
      refused(member.page, {
        ...notAnAdmin,
        priority: { error: "Request not found" },
      }));
    await test.step("a Viewer, on anyone's Request and on their own from before", async () => {
      const viewerRefusal = { error: VIEWER_REFUSED };
      // #661: a Viewer comments, so the comment isn't one of these.
      await refused(viewer.page, {
        priority: viewerRefusal,
        pickUp: viewerRefusal,
        delete: viewerRefusal,
        invite: viewerRefusal,
        changeRole: viewerRefusal,
        remove: notAnAdmin.remove,
      });
      for (const write of [writes.priority, writes.pickUp])
        expect(await sendAs(viewer.page, write, { [adas]: team.requests.viewer })).toEqual(viewerRefusal);
      expect(await sendAs(viewer.page, writes.delete, { [team.requests.member]: team.requests.viewer })).toEqual(
        viewerRefusal,
      );
    });
    await test.step("an Admin, about themselves", async () => {
      expect(await sendAs(page, writes.changeRole, { [target.id]: admin.id })).toEqual({
        error: "You can’t change your own role. Ask another Admin to do it.",
      });
      expect(await sendAs(page, writes.remove, { [target.id]: admin.id })).toEqual({
        ok: false,
        code: "CANNOT_REMOVE_YOURSELF",
      });
    });
    await test.step("a Member deletes someone else's Request", async () => {
      expect(await sendAs(member.page, writes.delete, { [team.requests.member]: adas })).toEqual({
        error: "Only the Requester or a workspace admin can delete this Request.",
      });
    });

    await test.step("nothing changed", async () => {
      await expectReads(page, team.orgId, TITLES);
      for (const [id, title] of [
        [adas, "Ada's request"],
        [team.requests.viewer, "Vera's request"],
      ]) {
        await openRequest(page, id, title);
        await expect(page.getByText("0 comments", { exact: true })).toBeVisible();
        await expect(priorityPicker(page)).toHaveAccessibleName("Priority: No priority");
        // Still Open: the bar offers Pick up, or the fix for Vera's, which waits on a PRD (#718).
        const step = id === adas ? "Pick up" : "Add PRD or brief";
        await expect(
          page.locator('[data-slot="page-strip"]').getByRole("button", { name: step, exact: true }),
        ).toBeVisible();
      }
      await openMembers(page);
      await expect(people(page).getByRole("listitem")).toHaveCount(4);
      for (const [name, role] of [
        ["Ada Admin", "Admin"],
        ["Mina Member", "Member"],
        ["Vera Viewer", "Viewer"],
        ["Tara Viewer", "Viewer"],
      ])
        await expect(roleOf(page, name, role)).toBeVisible();
      await expect(invitations(page)).toHaveCount(0);
    });

    await test.step("the same writes are the Admin's to make", async () => {
      for (const name of ["comment", "priority", "pickUp", "delete", "invite", "changeRole"] as const)
        expect(await sendAs(page, writes[name]), name).toMatchObject({ success: true });
      await openRequest(page, adas, "Ada's request");
      await expect(commentBy(page, "Ada Admin")).toContainText("Sent straight to the server.");
      await expect(main(page).locator('[data-detail-meta="stage"]')).toHaveAttribute("data-status", "in_progress");
      await openMembers(page);
      await expect(roleOf(page, "Tara Viewer", "Admin")).toBeVisible();
      await expect(invitations(page)).toContainText(invited);
    });

    await test.step("a pending invitation is only an Admin's to revoke", async () => {
      const revoke = await captureAction(page, "invitationId", () =>
        invitations(page)
          .getByRole("button", { name: `Revoke the invitation for ${invited}`, exact: true })
          .click(),
      );
      expect(await sendAs(member.page, revoke)).toEqual({ error: "Only Admins can revoke invitations." });
      expect(await sendAs(viewer.page, revoke)).toEqual({ error: VIEWER_REFUSED });
      await openMembers(page);
      await expect(invitations(page)).toContainText(invited);
      expect(await sendAs(page, revoke)).toEqual({ success: true });
      expect(await sendAs(page, writes.remove)).toEqual({ ok: true });
      await openMembers(page);
      await expect(people(page).getByRole("listitem")).toHaveCount(3);
      await expect(invitations(page)).toHaveCount(0);
    });
  } finally {
    await team.close();
    await deleteTestUser(target.id);
  }
});
