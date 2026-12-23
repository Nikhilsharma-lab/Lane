import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";

import {
  cleanupTestWorkspace,
  e2eDatabase,
  finishFirstRuns,
  provisionTestWorkspace,
  seedTestRequest,
} from "./helpers/cleanup";
import { addTestMember } from "./helpers/workspaces";
import { createTestUser, deleteTestUser, signInTestUser, type TestUser } from "./helpers/test-user";
import {
  LONG_PROJECT,
  OTHER_WORKSPACE,
  WORKSPACE,
  hydrated,
  row,
  type FrameWalk,
} from "./frame-sidebar-menus-fixtures";
import {
  accountMenuOnlyCloses,
  adminKeepsInviteAndShortcuts,
  projectMenuAtOnce,
  projectMenuOnlyCloses,
} from "./frame-sidebar-menus-menu-steps";
import {
  counterNearLimit,
  duplicateNameRefused,
  nameFitsWhole,
  newProjectReadsOnce,
  pickerPicksExisting,
  trailCutsWorkspaceFirst,
} from "./frame-sidebar-menus-project-steps";
import {
  memberSeesMembers,
  offlineMovesKeepPage,
  offlineSwitchStaysUsable,
  tapBesideNavigation,
} from "./frame-sidebar-menus-offline-and-devices-steps";

// #269 (Build 4, walk findings A15, A16, A17, A19, A110, A111, A112, A113, A122, A123, A126, A127): the sidebar,
// the account menu and New Project, driven the way a person uses them. An Admin with two workspaces and a
// Member of the first walk them on desktop; the Admin then walks the navigation peek on a phone and a tablet.

test("the sidebar, account menu and New Project: menus only close, names and limits are clear, offline never freezes", async ({
  page,
  context,
  browser,
}, testInfo) => {
  test.setTimeout(900_000);
  const admin = await createTestUser("frame-admin");
  let member: TestUser | undefined;
  try {
    const otherOrgId = await provisionTestWorkspace({
      userId: admin.id,
      email: admin.email,
      name: "Priya Raman",
      workspaceName: OTHER_WORKSPACE,
    });
    const orgId = await provisionTestWorkspace({
      userId: admin.id,
      email: admin.email,
      name: "Priya Raman",
      workspaceName: WORKSPACE,
    });
    member = await createTestUser("frame-member");
    await addTestMember(orgId, member.id, "member");
    const request = await seedTestRequest(admin.id, "Frame check Request");
    const other = await seedTestRequest(admin.id, "Another frame Request");
    const sql = e2eDatabase();
    try {
      await sql`update profiles set full_name = 'Daniel Okafor', role = 'developer' where id = ${member.id}`;
      await finishFirstRuns(sql, orgId, [member.id], "joined");
      const longProject = randomUUID();
      await sql`insert into projects (id, org_id, name, created_by) values (${randomUUID()}, ${orgId}, 'Checkout', ${admin.id}), (${longProject}, ${orgId}, ${LONG_PROJECT}, ${admin.id})`;
      await sql`update requests set project_id = ${longProject} where id = ${request.id}`;
    } finally {
      await sql.end();
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login", { timeout: 120_000 }); // the dev server compiles sign-in on first visit
    await signInTestUser(page, admin, orgId);
    await page.goto("/");
    await expect(row(page, request.id)).toBeVisible({ timeout: 60_000 });
    await hydrated(page);
    const title = row(page, other.id).getByText("Another frame Request");
    const walk: FrameWalk = {
      page,
      context,
      browser,
      testInfo,
      admin,
      member,
      orgId,
      otherOrgId,
      request,
      other,
      title,
    };

    await test.step("A113 and A123: an Admin keeps Invite and manage members; Keyboard shortcuts opens the list", async () => {
      await adminKeepsInviteAndShortcuts(walk);
    });

    await test.step("A16: a click outside the account menu only closes it", async () => {
      await accountMenuOnlyCloses(walk);
    });

    await test.step("A16: a click outside a Project's right-click menu only closes it", async () => {
      await projectMenuOnlyCloses(walk);
    });

    await test.step("A122: with motion turned off a Project's right-click menu appears and goes at once", async () => {
      await projectMenuAtOnce(walk);
    });

    await test.step("A112: an everyday name fits whole beside the arrow, Search and New Request, in the peek too; a long one is cut, with a tip", async () => {
      await nameFitsWhole(walk);
    });

    await test.step("A17: New Project with keyboard focus reads New Project once", async () => {
      await newProjectReadsOnce(walk);
    });

    await test.step("A19: a name that exists, in other capitals, is refused under the field and the text stays", async () => {
      await duplicateNameRefused(walk);
    });

    await test.step("A110: the counter appears near the 80-character limit and the field stops at 80", async () => {
      await counterNearLimit(walk);
    });

    await test.step("New Request's Project picker: a name that exists, in other capitals, quietly picks that Project", async () => {
      await pickerPicksExisting(walk);
    });

    await test.step("#696: at 1024 the Request trail cuts the workspace name before the Project, and never the code", async () => {
      await trailCutsWorkspaceFirst(walk);
    });

    await test.step("A127: offline, a sidebar link and a ⌘K move keep the page and say it's offline", async () => {
      await offlineMovesKeepPage(walk);
    });

    await test.step("A111: offline, Switch workspace says it couldn't and stays usable; online, Try again switches", async () => {
      await offlineSwitchStaysUsable(walk);
    });

    await test.step("A113: a Member sees Members, which opens Settings → Members", async () => {
      await memberSeesMembers(walk);
    });

    for (const device of [
      { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true },
      { name: "tablet", viewport: { width: 768, height: 1024 }, isMobile: false },
    ]) {
      await test.step(`A15: on a ${device.name}, a tap beside the open navigation only closes it`, async () => {
        await tapBesideNavigation(walk, device);
      });
    }
  } finally {
    await context.setOffline(false);
    await cleanupTestWorkspace(admin.id);
    await deleteTestUser(admin.id);
    if (member) {
      await cleanupTestWorkspace(member.id);
      await deleteTestUser(member.id);
    }
  }
});
