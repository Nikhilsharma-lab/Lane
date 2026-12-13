// PROTOTYPE (#599), throwaway: seeds a local workspace, opens /proto-report-bug headed in four browsers (one per role)
// for Nikhil to flip through, and deletes everything when he presses Resume (or closes the inspector). Local database
// only. Run it with scripts/proto-599.sh. Never part of a suite.
import { test } from "./helpers/test";
import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";
import { withE2EDatabase } from "./helpers/database";
import type { Page } from "@playwright/test";

test.skip(process.env.LANE_E2E_LOCAL_DATABASE !== "1", "a local lane_test_* database only");

const TITLES = [
  "Checkout asks returning customers for their card again",
  "Onboarding checklist forgets the steps a teammate already finished on another device",
  "Search",
  "Export to CSV drops the last column when a Project name has a comma in it",
  "Invite emails land in spam for Outlook users",
  "Dark mode makes the chart legend unreadable",
];

test("PROTOTYPE #599: flip through the Report a bug versions", async ({ browser }) => {
  test.setTimeout(0);
  const team = await createRoleWorkspace(browser, "Northwind Commerce, Logistics and Self-serve Onboarding");
  const { orgId, people } = team;
  try {
    await withE2EDatabase(
      (sql) => sql`update profiles set full_name = 'Mina Okonkwo-Fitzgerald de la Cruz' where id = ${people.member.id}`,
    );
    for (const [index, title] of TITLES.entries())
      await seedRoleRequest(orgId, index % 2 ? people.member : people.admin, title, { prd: index % 3 === 0 });
    await seedRoleRequest(orgId, people.guest, "The Guest’s own Request about slow page loads", {
      guestSubmission: true,
    });
    for (const { name, email, password } of Object.values(people)) console.log(`${name}: ${email} / ${password}`);

    const open = async (page: Page, v: number, width = 1440) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/proto-report-bug?v=${v}`);
      await page.locator('[data-proto-slot="sidebar-foot"] button').first().waitFor({ state: "attached" });
    };
    const shots = process.env.PROTO_599_SHOTS;
    if (!shots) {
      await open(people.member.page, 1);
      await open(people.guest.page, 2);
      await open(people.viewer.page, 3);
      await open(people.admin.page, 1);
      await people.admin.page.pause();
      return;
    }

    // The agent's own check: every version, light and dark, four widths, popup open, keys, console watched.
    const problems: string[] = [];
    const { page } = people.admin;
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(error.message));
    const opener = (v: number) =>
      v === 3
        ? page.locator('[data-proto-slot="main-top"] button', { hasText: "Report a bug" })
        : page.locator('[data-proto-slot="sidebar-foot"] button[aria-haspopup="dialog"]').first();
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const v of [1, 2, 3]) {
        await open(page, v);
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${shots}/v${v}-1440-${theme}.png` });
        await opener(v).click();
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${shots}/v${v}-1440-${theme}-open.png` });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
      }
    }
    await page.emulateMedia({ colorScheme: "light" });
    for (const width of [1024, 768, 390])
      for (const v of [1, 2, 3]) {
        await open(page, v, width);
        await page.waitForTimeout(900);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        if (sideways) problems.push(`v${v} at ${width}: sideways scroll`);
        await page.screenshot({ path: `${shots}/v${v}-${width}.png` });
        if (!(await opener(v).isVisible())) {
          await page
            .locator('[data-sidebar-expand]:visible, button[aria-label="Open navigation"]:visible')
            .first()
            .click();
          await page.waitForTimeout(600);
          await page.screenshot({ path: `${shots}/v${v}-${width}-sidebar.png` });
        }
        await opener(v).focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${shots}/v${v}-${width}-open.png` });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
      }

    // Keys: Enter opens from the card, Escape closes, focus goes back to what opened it; ⌘Enter sends.
    for (const v of [1, 2, 3]) {
      await open(page, v);
      await page.waitForTimeout(700);
      await opener(v).focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      const focusedField = await page.evaluate(() => document.activeElement?.tagName);
      await page.keyboard.type("The chart legend overlaps the axis when I resize the window.");
      await page.keyboard.press("Meta+Enter");
      await page.waitForTimeout(1300);
      await page.screenshot({ path: `${shots}/v${v}-sent.png` });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      await opener(v).focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      const back = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 40));
      console.log(`v${v}: Enter focused ${focusedField}; after Escape focus is on "${back}"`);
    }
    // Folding: v1's X folds the card to a row, which survives a reload.
    await open(page, 1);
    await page.getByRole("button", { name: "Fold into a row" }).click();
    await page.reload();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${shots}/v1-folded.png` });
    for (const [who, v] of [
      ["member", 1],
      ["guest", 2],
      ["viewer", 3],
    ] as const) {
      const other = people[who].page;
      await open(other, v);
      await other.waitForTimeout(900);
      await other.screenshot({ path: `${shots}/${who}-v${v}.png` });
    }
    console.log(`Console problems: ${problems.length ? problems.join("\n") : "none"}`);
  } finally {
    await withE2EDatabase((sql) => sql`delete from requests where org_id = ${orgId}`);
    await team.close();
  }
});
