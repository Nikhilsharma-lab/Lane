import { test } from "@playwright/test";

import { cleanupTestWorkspace, e2eDatabase, finishFirstRuns, provisionTestWorkspace } from "./helpers/cleanup";
import { addTestMember } from "./helpers/workspaces";
import { CONVERSION_RATE, seedMetricDefinitions } from "./helpers/metric-definitions";
import { createTestUser, deleteTestUser, signInTestUser, type TestUser } from "./helpers/test-user";
import {
  jumpMarksRow,
  mousePickLeavesNoRing,
  offlineRoleGoesBack,
  phoneStripShowsSection,
  slashBeforeCodeRuns,
  slashRightAfterLoad,
} from "./settings-getting-around-search-and-role-steps";
import {
  addMetricFromStandardMetrics,
  archiveAndUndo,
  definitionFromGuide,
  inviteFieldSaysWhatsWrong,
  memberToldWhoFor,
  mergeConfirmation,
  peopleSearchAndRoleGuide,
} from "./settings-getting-around-members-and-metrics-steps";

// #288 (Build 8.2 of #256): Members, Metrics and getting around Settings, as a person uses them. An Admin and a
// Member share one temporary workspace. Nothing is invited for real (the invite checks stop at the field's messages)
// and the Archive is undone; a merge is only opened and cancelled.

test("Settings: getting around, the Role row, Members' invite field, Metrics' Archive Undo and Merge, and who a section is for", async ({
  page,
  browser,
}) => {
  test.setTimeout(900_000);
  const admin = await createTestUser("settings-288-admin");
  let member: TestUser | undefined;
  try {
    const orgId = await provisionTestWorkspace({
      userId: admin.id,
      email: admin.email,
      name: "Lane E2E",
      workspaceName: `Lane E2E Settings 288 ${Date.now()}`,
    });
    member = await createTestUser("settings-288-member");
    await addTestMember(orgId, member.id, "member");
    const sql = e2eDatabase();
    try {
      await sql`update profiles set full_name = 'Lane E2E Member' where id = ${member.id}`;
      await finishFirstRuns(sql, orgId, [member.id], "joined");
      // #288: a metric saved before definitions were guided, with no "how it's counted" yet.
      await sql`insert into metric_definitions(org_id,name,unit,created_by) values (${orgId},'Trials started','count',${admin.id})`;
    } finally {
      await sql.end();
    }
    // Two percentage metrics to archive and merge; a new workspace's library starts empty (#530).
    await seedMetricDefinitions(orgId, admin.id, [CONVERSION_RATE, { name: "Feature adoption rate", unit: "percent" }]);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/login", { timeout: 120_000 });
    await signInTestUser(page, admin, orgId);

    await test.step("D20: / opens Settings search straight after the page loads, with nothing focused first", async () => {
      await slashRightAfterLoad(page);
    });

    await test.step("D20: / pressed before Settings' code has run still opens search once it has", async () => {
      await slashBeforeCodeRuns(page);
    });

    await test.step("D21: a search jump marks the row it lands on; Google lands on the Google row", async () => {
      await jumpMarksRow(page);
    });

    await test.step("D35: a pick with the mouse leaves no ring on Role", async () => {
      await mousePickLeavesNoRing(page);
    });

    await test.step("D3: offline, a Role change goes back, offers Try again and stays in Lane", async () => {
      await offlineRoleGoesBack(page);
    });

    await test.step("D19: on a phone the section strip shows the open section", async () => {
      await phoneStripShowsSection(page);
    });

    await test.step("Members: the invite field says what's wrong, and the draft survives switching sections", async () => {
      await inviteFieldSaysWhatsWrong(page);
    });

    await test.step("Members: search, and the role guide scrolls inside its own region on a phone", async () => {
      await peopleSearchAndRoleGuide(page, member);
    });

    await test.step("Metrics: a metric without how it's counted gets it from the guide, and then it's read-only (#288, #318)", async () => {
      await definitionFromGuide(page);
    });

    await test.step("Metrics: Add metric opens on the Standard metrics; Describe your own is one page, with Back (#528, #529)", async () => {
      await addMetricFromStandardMetrics(page);
    });

    await test.step("Metrics: Archive happens at once, and Undo restores it", async () => {
      await archiveAndUndo(page);
    });

    await test.step("Metrics: Merge opens Lane's red confirmation on Cancel", async () => {
      await mergeConfirmation(page);
    });

    await test.step("A Member is told who Billing is for, and why a metric has no Archive or Merge", async () => {
      await memberToldWhoFor(browser, member, orgId);
    });
  } finally {
    await cleanupTestWorkspace(admin.id);
    await deleteTestUser(admin.id);
    if (member) {
      await cleanupTestWorkspace(member.id);
      await deleteTestUser(member.id);
    }
  }
});
