/**
 * #718 (spec #715, "The bar on phones"): at 390 every slot state keeps the Request's code whole and the bar inside the
 * screen. Your step's button and "Add PRD or brief" stay in the bar ("Add PRD" there, its name whole); whose step it
 * is, "Needs a PRD or brief from ‹name›" and "Close opens on ‹date›" leave it and read in full under the title. More
 * actions holds Subscribe and the stepper too (#696). Closed, whose slot is empty, is the first render's to check.
 */
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { barActionLabels, requestBar as bar } from "./helpers/bar-more-actions";
import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";

const DAY_MS = 86_400_000;
const utcDay = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

/** Picked up by `assignee` and marked Done, and, with `dueIn`, released 30 days ago with its result due then. */
async function doneBy(id: string, requesterId: string, assigneeId: string, dueIn?: number) {
  const fact =
    dueIn === undefined
      ? null
      : {
          exposureDate: utcDay(-30),
          audience: "All shoppers",
          evidence: "Rollout log",
          dueDate: utcDay(dueIn),
          startDate: utcDay(-30),
          windowKind: "relative",
        };
  const releaseState = fact && {
    version: 1,
    ownerId: requesterId,
    release: fact,
    history: [
      {
        operationId: randomUUID(),
        fingerprint: "0".repeat(64),
        actorId: assigneeId,
        at: new Date(Date.now() - 30 * DAY_MS).toISOString(),
        input: { kind: "release" },
        previousRelease: null,
        release: fact,
        previousOwnerId: requesterId,
        ownerId: requesterId,
        revision: 1,
      },
    ],
  };
  await withE2EDatabase(
    (sql) => sql`
      update requests set status = 'done', assigned_to = ${assigneeId}, picked_up_at = ${new Date(Date.now() - 40 * DAY_MS)},
        done_at = ${new Date(Date.now() - 31 * DAY_MS)}, release_state = ${releaseState ? sql.json(releaseState) : null}
      where id = ${id}`,
  );
}

// Release history is immutable, so a released Request outlives its workspace's delete; the test drops its own first.
const dropRequests = (orgId: string) =>
  withE2EDatabase((sql) =>
    sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const table of ["request_expected_impact_revisions", "request_agreements", "request_subscriptions"])
        await tx`delete from ${tx(table)} where org_id = ${orgId}`;
      await tx`delete from requests where org_id = ${orgId}`;
    }),
  );

test("at 390 every slot state keeps the code whole, and its lines read in full under the title (#718)", async ({
  browser,
}, info) => {
  test.skip(
    process.env.LANE_E2E_LOCAL_DATABASE !== "1",
    "deletes released Requests past their guard: a local lane_test_* database only",
  );
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Slot States");
  try {
    const { admin, member, viewer } = team.people;
    const orgId = team.orgId;
    // Ada filed each one and, where it was picked up, has it.
    const ready = await seedRoleRequest(orgId, admin, "Checkout asks for the card again", { prd: true });
    const needsPrd = await seedRoleRequest(orgId, admin, "Saved cards vanish after an update");
    const working = await seedRoleRequest(orgId, admin, "Receipts arrive twice", { prd: true });
    const done = await seedRoleRequest(orgId, admin, "The invoice page is blank", { prd: true });
    const early = await seedRoleRequest(orgId, admin, "Export drops the last row", { prd: true });
    const due = await seedRoleRequest(orgId, admin, "Refunds take a week", { prd: true });
    const noMeasure = await withE2EDatabase(async (sql) => {
      const [{ id }] = await sql<{ id: string }[]>`
        insert into requests ${sql({ org_id: orgId, title: "Fix the button label", description: "A copy change.", created_by: admin.id, no_measurable_impact_reason: "A copy change" })}
        returning id`;
      await sql`update requests set status = 'in_progress', assigned_to = ${admin.id}, picked_up_at = now() where id = ${working}`;
      return id;
    });
    await doneBy(done, admin.id, admin.id);
    await doneBy(noMeasure, admin.id, member.id);
    await doneBy(early, admin.id, admin.id, 5);
    await doneBy(due, admin.id, admin.id, -2);
    const opens = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
      .format(new Date(`${utcDay(5)}T00:00:00Z`))
      .replace(/ \d{4}$/, "");

    type Case = { who: Page; name: string; id: string } & (
      | { button: string; shows?: string }
      | { line: string | RegExp }
    );
    const cases: Case[] = [
      { who: admin.page, name: "admin-pick-up", id: ready, button: "Pick up" },
      { who: viewer.page, name: "viewer-pick-up", id: ready, line: "Waiting for someone to pick it up" },
      { who: admin.page, name: "admin-add-prd", id: needsPrd, button: "Add PRD or brief", shows: "Add PRD" },
      { who: member.page, name: "member-needs-prd", id: needsPrd, line: "Needs a PRD or brief from Ada" },
      { who: admin.page, name: "admin-mark-done", id: working, button: "Mark Done" },
      { who: member.page, name: "member-their-step", id: working, line: "Ada to mark it Done" },
      { who: admin.page, name: "admin-record-release", id: done, button: "Record release" },
      { who: viewer.page, name: "viewer-their-step", id: done, line: "Ada to record the release" },
      // Nikhil, 2026-12-30: at 640px and below it reads "Close", its name whole, as "Add PRD or brief" reads "Add PRD".
      { who: admin.page, name: "admin-close-without", id: noMeasure, button: "Close without a result", shows: "Close" },
      { who: member.page, name: "member-close-their", id: noMeasure, line: "Ada to close it" },
      // The day, with its year when it falls in another one.
      {
        who: admin.page,
        name: "admin-close-opens",
        id: early,
        line: new RegExp(`^Close opens on ${opens}( \\d{4})?$`),
      },
      { who: admin.page, name: "admin-close", id: due, button: "Close Request" },
    ];
    for (const each of cases) {
      await test.step(each.name, async () => {
        const page = each.who;
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`/requests/${each.id}`);
        await expect(page.locator("#request-title")).toBeVisible();
        const strip = bar(page);
        if ("button" in each) {
          const action = strip.getByRole("button", { name: each.button, exact: true });
          await expect(action).toBeVisible();
          // What it shows, not its whole text: the rest of the label is in the page, unseen.
          if (each.shows)
            await expect
              .poll(() => action.evaluate((button) => (button as HTMLElement).innerText.trim()))
              .toBe(each.shows);
        } else {
          // In full under the title, and not in the bar.
          await expect(strip.getByText(each.line, { exact: typeof each.line === "string" })).toBeHidden();
          const line = page
            .getByRole("main")
            .getByText(each.line, { exact: typeof each.line === "string" })
            .filter({ visible: true });
          await expect(line).toBeVisible();
          const title = (await page.locator("#request-title").boundingBox())!;
          expect((await line.boundingBox())!.y, "the line sits under the title").toBeGreaterThan(title.y);
          expect(
            await line.evaluate((words) => words.scrollWidth - words.clientWidth),
            "the line is cut",
          ).toBeLessThanOrEqual(0);
        }
        const fit = await strip.evaluate((element) => {
          const code = element.querySelector('[aria-current="page"] > *')!;
          return {
            spill: element.scrollWidth - element.clientWidth,
            code: code.textContent,
            cut: code.scrollWidth - code.clientWidth,
          };
        });
        expect(fit.code).toMatch(/^LAN-\d+$/);
        // Soft, so one state's failure still lets the rest be walked and drawn.
        expect.soft(fit.cut, `the code is cut (${each.name})`).toBeLessThanOrEqual(0);
        expect.soft(fit.spill, `the bar spills (${each.name})`).toBeLessThanOrEqual(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: info.outputPath(`slot-390-${each.name}.png`) });
      });
    }

    await test.step("on a phone More actions also holds Subscribe and the stepper's Previous and Next", async () => {
      const page = admin.page;
      await page.goto(`/requests/${ready}`);
      await expect(page.locator("#request-title")).toBeVisible();
      await expect(bar(page).getByRole("button", { name: "Unsubscribe", exact: true })).toBeHidden();
      const labels = await barActionLabels(page);
      // Ada filed it, so she is subscribed.
      expect(labels.slice(0, 3)).toEqual(["Copy link", "Copy code", "Unsubscribe"]);
      expect(labels).toEqual(expect.arrayContaining(["Edit Request", "Delete Request"]));
      expect(labels.at(-1)).toBe("Delete Request");
      await expect
        .poll(async () => (await barActionLabels(page)).some((label) => /^(Previous|Next) Request$/.test(label)))
        .toBe(true);
    });

    await test.step("at 1440 the slot's words are whole in the bar", async () => {
      const page = admin.page;
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/requests/${needsPrd}`);
      const fix = bar(page).getByRole("button", { name: "Add PRD or brief", exact: true });
      await expect
        .poll(() => fix.evaluate((button) => (button as HTMLElement).innerText.trim()))
        .toBe("Add PRD or brief");
      expect(await barActionLabels(page)).toEqual(["Copy link", "Copy code", "Edit Request", "Delete Request"]);
    });
  } finally {
    await dropRequests(team.orgId);
    await team.close();
  }
});
