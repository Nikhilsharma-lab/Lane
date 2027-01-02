/**
 * #718: the Request page's bar at 390, for every slot state. The code stays whole, a button that doesn't fit shortens
 * before it is cut (its name stays whole), and the slot's lines leave the bar and read in full under the title and
 * its meta line (#719). Split from request-page-inbox-layout.spec.ts (#719, the token budget).
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";
import { streamedIn } from "./helpers/streamed";
import { done, doneWithoutMeasure, dropRequests, inProgress, measuring, unfinishedGoal } from "./request-bar-fixtures";

const bar = (page: Page) => page.locator('[data-slot="page-strip"]').first();

test("at 390 every slot state keeps the code whole, and its lines read in full under the title (#718)", async ({
  browser,
}, info) => {
  test.skip(process.env.LANE_E2E_LOCAL_DATABASE !== "1", "seeds released Requests: a local lane_test_* database only");
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Phone Slot");
  try {
    const { admin, member, viewer } = team.people;
    const orgId = team.orgId;
    const id = {
      ready: await seedRoleRequest(orgId, admin, "Ready for pickup", { prd: true }),
      prd: await seedRoleRequest(orgId, admin, "Waits on a PRD"),
      goal: await unfinishedGoal(orgId, admin, "Waits on the goal"),
      working: await inProgress(orgId, admin, member, "Being built"),
      done: await done(orgId, admin, member, "Built"),
      noResult: await doneWithoutMeasure(orgId, admin, member, "A copy change"),
      early: (await measuring(orgId, admin.id, "Measuring for a while", 5)).id,
      due: (await measuring(orgId, admin.id, "Result due", -2)).id,
    };
    // Whose bar, which Request, and the slot's one button (by its name, then what it shows) or its one line.
    const cases: [typeof admin, keyof typeof id, { button: string; shows?: string } | { line: RegExp }][] = [
      [member, "ready", { button: "Pick up" }],
      [viewer, "ready", { line: /^Waiting for someone to pick it up$/ }],
      [admin, "prd", { button: "Add PRD or brief", shows: "Add PRD" }],
      [member, "prd", { line: /^Needs a PRD or brief from Ada$/ }],
      [admin, "goal", { button: "Finish the goal" }],
      [viewer, "goal", { line: /^Needs a goal from Ada$/ }],
      [member, "working", { button: "Mark Done" }],
      [admin, "working", { line: /^Mina to mark it Done$/ }],
      [member, "done", { button: "Record release" }],
      [viewer, "done", { line: /^Mina to record the release$/ }],
      [admin, "noResult", { button: "Close without a result", shows: "No result" }],
      [member, "noResult", { line: /^Ada to close it$/ }],
      [admin, "early", { line: /^Close opens on \d+ \w+( \d{4})?$/ }],
      [member, "early", { line: /^Ada to close it$/ }],
      [admin, "due", { button: "Close Request" }],
    ];
    for (const [person, which, slot] of cases) {
      const { page } = person;
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/requests/${id[which]}`);
      await streamedIn(page);
      await expect(page.locator("#request-title")).toBeVisible();
      const strip = bar(page);
      await expect(strip.locator('[aria-current="page"]')).toHaveText(/^LAN-\d+$/);
      if ("button" in slot) {
        const button = strip.getByRole("button", { name: slot.button, exact: true });
        await expect(button).toBeVisible();
        // Add PRD or brief and Close without a result shorten before the code is cut; their names stay whole.
        expect((await button.innerText()).trim()).toBe(slot.shows ?? slot.button);
      } else {
        await expect(strip.getByText(slot.line)).toBeHidden();
        const line = page.getByRole("main").getByText(slot.line).filter({ visible: true });
        await expect(line).toBeInViewport({ ratio: 1 });
        const title = (await page.locator("#request-title").boundingBox())!;
        expect((await line.boundingBox())!.y, `${which}: the line sits under the title`).toBeGreaterThan(title.y);
        expect(await line.evaluate((words) => words.scrollWidth - words.clientWidth), `${which}: the line is cut`).toBe(
          0,
        );
      }
      const fit = await strip.evaluate((element) => {
        const words = element.querySelector('[aria-current="page"] > *') ?? element;
        return { spill: element.scrollWidth - element.clientWidth, cut: words.scrollWidth - words.clientWidth };
      });
      expect(fit.spill, `${which}: the bar fits at 390`).toBeLessThanOrEqual(1);
      expect(fit.cut, `${which}: the code is cut at 390`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`slot-390-${which}-${person.name.split(" ")[0]}.png`) });
    }
    // Wider, the button says it whole.
    await admin.page.setViewportSize({ width: 768, height: 900 });
    await admin.page.goto(`/requests/${id.prd}`);
    const fix = bar(admin.page).getByRole("button", { name: "Add PRD or brief", exact: true });
    await expect(fix).toBeVisible();
    expect((await fix.innerText()).trim()).toBe("Add PRD or brief");
  } finally {
    await dropRequests(team.orgId);
    await team.close();
  }
});
