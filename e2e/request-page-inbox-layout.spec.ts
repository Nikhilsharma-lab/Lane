/**
 * #635: the Request page in the Inbox layout. The bar (Back, the stepper on a deep link, the one next step or who it
 * waits on, the panel toggle), the title in the bar once it scrolls away, the Conversation jump, and the side panel:
 * the Requester's card, the editable properties, the Requester's other Requests under `seeable`, ] folding it for
 * good, and the popup below the 1080px dock width.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, hydrated, seedComment, seedRoleRequest } from "./helpers/role-workspace";
import { settled } from "./helpers/settled";
import { streamedIn } from "./helpers/streamed";
import { done, doneWithoutMeasure, dropRequests, inProgress, measuring, unfinishedGoal } from "./request-bar-fixtures";

const bar = (page: Page) => page.locator('[data-slot="page-strip"]').first();
const panel = (page: Page) => page.getByRole("complementary", { name: "Details", exact: true });
const stepper = (page: Page) => page.getByRole("group", { name: /^Request \d+ of \d+ in the list$/ });

/** Sets a Request's age and, for work in progress, who has it. */
async function shape(id: string, daysAgo: number, assignedTo?: string) {
  await withE2EDatabase(
    (sql) =>
      sql`update requests set created_at = now() - make_interval(days => ${daysAgo}),
        status = ${assignedTo ? "in_progress" : "open"}, assigned_to = ${assignedTo ?? null},
        picked_up_at = ${assignedTo ? sql`now()` : null} where id = ${id}`,
  );
}

test("the Request page's bar, stepper, side panel and fold, for each role (#635)", async ({ browser }, info) => {
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Inbox Layout");
  try {
    const { admin, member, viewer } = team.people;
    const orgId = team.orgId;
    const older = await seedRoleRequest(orgId, admin, "Saved cards vanish after an update");
    const newer = await seedRoleRequest(orgId, admin, "Checkout asks for the card again");
    const working = await seedRoleRequest(orgId, admin, "Receipts arrive twice");
    const memberOlder = await seedRoleRequest(orgId, member, "The invoice page is blank");
    const memberNewer = await seedRoleRequest(orgId, member, "Export drops the last row");
    await shape(memberOlder, 6);
    await shape(older, 5);
    await shape(newer, 4);
    await shape(memberNewer, 3);
    await shape(working, 2, admin.id);
    // #696: a Project, so the bar's trail is the workspace, the Project and the code.
    await withE2EDatabase(async (sql) => {
      const [{ id: project }] = await sql`
        insert into projects (org_id, name, created_by) values (${orgId}, 'Onboarding and trials', ${admin.id}) returning id`;
      await sql`update requests set project_id = ${project} where id = ${newer}`;
    });
    await seedComment(newer, member, "Seen on iOS too.");
    await seedComment(newer, admin, "Thanks, looking.");
    // The list's default order: Open newest first (memberNewer, newer, older, memberOlder), then In progress (working).

    // Admin, from a link: Back, the stepper in the default order, the slot and the toggle. The Request waits on a PRD,
    // which Ada filed, so the slot offers her the fix (#718).
    const page = admin.page;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/requests/${newer}`);
    await expect(bar(page).getByRole("link", { name: "Back to Requests" })).toBeVisible();
    await expect(stepper(page)).toHaveAccessibleName("Request 2 of 5 in the list");
    await expect(stepper(page)).toContainText("2 of 5");
    await expect(bar(page).getByRole("button", { name: "Add PRD or brief", exact: true })).toBeVisible();
    await expect(bar(page).getByRole("button", { name: "Pick up" })).toHaveCount(0);
    const toggle = bar(page).getByRole("button", { name: "Hide details" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    // The side panel: the card, the properties and the Requester's other Requests, newest first.
    await expect(panel(page)).toContainText("Ada Admin");
    await expect(panel(page).getByRole("combobox", { name: /^Priority: / })).toBeVisible();
    const others = panel(page).getByRole("region", { name: "Other Requests" });
    await expect(others.getByRole("link")).toHaveText([/Receipts arrive twice/, /Saved cards vanish/]);
    await page.screenshot({ path: info.outputPath("admin-1440.png") });

    // Conversation (2) moves focus and scroll to the Conversation.
    await hydrated(page.getByRole("link", { name: "Conversation (2)" }));
    await page.getByRole("link", { name: "Conversation (2)" }).click();
    await expect(page.locator("#conversation-heading")).toBeFocused();
    await expect(page.locator("#conversation-heading")).toBeInViewport();

    // The title shows in the bar once it scrolls away, and goes once it's back.
    await page.setViewportSize({ width: 1440, height: 420 });
    await page.locator("[data-detail-body]").evaluate((body) => body.scrollTo({ top: body.scrollHeight }));
    await expect(bar(page).locator("[data-detail-bar-title]")).toHaveText("Checkout asks for the card again");
    await page.locator("[data-detail-body]").evaluate((body) => body.scrollTo({ top: 0 }));
    await expect(bar(page).locator("[data-detail-bar-title]")).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 900 });

    // A property changed in the side panel saves. The picker shows High at once; the reload waits for the save's
    // answer, setRequestPriority(id, "high", context), or it reads the Request before the save lands.
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        (response.request().postData() ?? "").startsWith(`["${newer}","high",`),
    );
    await panel(page)
      .getByRole("combobox", { name: /^Priority: / })
      .click();
    await page.getByRole("option", { name: "High" }).click();
    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(panel(page).getByRole("combobox", { name: "Priority: High" })).toBeVisible();

    // J and K step through the default order; the last Request disables next, the first previous.
    await expect(stepper(page)).toContainText("2 of 5");
    await hydrated(stepper(page).getByRole("button", { name: "Next Request" }));
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${older}$`));
    await expect(stepper(page)).toContainText("3 of 5");
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${memberOlder}$`));
    await expect(stepper(page)).toContainText("4 of 5");
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${working}$`));
    await expect(stepper(page).getByRole("button", { name: "Next Request" })).toBeDisabled();
    // Admin has the work in progress: Mark Done is theirs.
    await expect(bar(page).getByRole("button", { name: "Mark Done", exact: true })).toBeVisible();
    await page.goto(`/requests/${memberNewer}`);
    await expect(stepper(page)).toContainText("1 of 5");
    await expect(stepper(page).getByRole("button", { name: "Previous Request" })).toBeDisabled();

    // ] folds the panel; it stays folded after a reload and on the next Request, and ] brings it back.
    await hydrated(toggle);
    await page.keyboard.press("]");
    await expect(panel(page)).toHaveCount(0);
    await expect(bar(page).getByRole("button", { name: "Show details" })).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await expect(page.locator("#request-title")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    await expect(stepper(page)).toContainText("1 of 5");
    await hydrated(stepper(page).getByRole("button", { name: "Next Request" }));
    await page.keyboard.press("j");
    await expect(page).toHaveURL(new RegExp(`/requests/${newer}$`));
    await expect(panel(page)).toHaveCount(0);
    // Folded, the state line carries Status and Priority.
    await expect(page.getByRole("group", { name: /^Properties: Open/ })).toBeVisible();
    await page.keyboard.press("]");
    await expect(panel(page)).toBeVisible();

    // At 1024 the toggle opens the panel in the popup; at 390 that popup is a bottom sheet.
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(panel(page)).toBeHidden();
      const show = bar(page).getByRole("button", { name: "Show details" });
      await show.click();
      const dialog = page.getByRole("dialog", { name: "Details" });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("Ada Admin");
      if (width === 390) {
        // The sheet slides up from below the screen: measure it once it rests.
        await settled(dialog);
        const box = (await dialog.boundingBox())!;
        expect(Math.round(box.y + box.height), "the sheet meets the bottom of the screen").toBeGreaterThanOrEqual(799);
        expect(Math.round(box.width)).toBeGreaterThanOrEqual(388);
      }
      await page.screenshot({ path: info.outputPath(`admin-popup-${width}.png`) });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(show).toBeFocused();
      const edge = await bar(page).evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(edge, `the bar fits at ${width}px`).toBeLessThanOrEqual(1);
    }

    // #696 (R1): from 768 to 1079 the bar holds the trail, the tools and, once it scrolls away, the title. Nothing
    // draws over anything, the code stays whole and the Project is still there.
    for (const width of [768, 1024, 1079]) {
      await page.setViewportSize({ width, height: 420 });
      await page.locator("[data-detail-body]").evaluate((body) => body.scrollTo({ top: body.scrollHeight }));
      await expect(bar(page).locator("[data-detail-bar-title]")).toHaveText("Checkout asks for the card again");
      const crumbs = bar(page).getByRole("navigation", { name: "Breadcrumb" });
      await expect(crumbs.getByRole("link", { name: "Onboarding and trials" })).toBeVisible();
      const code = crumbs.locator('[aria-current="page"]');
      await expect(code).toHaveText(/^LAN-\d+$/);
      const parts = await bar(page).evaluate((strip) => {
        const drawn = [...strip.querySelectorAll("nav li, [data-detail-bar-title], :is(button, a):not(nav *)")].filter(
          (element) => element.getBoundingClientRect().width > 0,
        );
        const boxes = drawn.map((element) => {
          const box = element.getBoundingClientRect();
          const name = (element.getAttribute("aria-label") ?? element.textContent ?? "").trim();
          return { name, left: box.left, right: box.right };
        });
        const over: string[] = [];
        for (const [index, a] of boxes.entries())
          for (const b of boxes.slice(index + 1))
            if (a.left < b.right - 0.5 && b.left < a.right - 0.5) over.push(`${a.name} over ${b.name}`);
        return { over, spill: strip.scrollWidth - strip.clientWidth };
      });
      expect(parts.over, `parts of the bar draw over each other at ${width}px`).toEqual([]);
      // A crumb with no room for two letters is hidden, never drawn as a sliver.
      const slivers = await crumbs
        .getByRole("link")
        .evaluateAll((links) =>
          links
            .filter((link) => link.scrollWidth > link.clientWidth && link.clientWidth < 28)
            .map((link) => link.textContent),
        );
      expect(slivers, `crumbs cut to a sliver at ${width}px`).toEqual([]);
      expect(parts.spill, `the bar fits at ${width}px with the title in it`).toBeLessThanOrEqual(1);
      expect(
        await code.evaluate((element) => {
          const words = element.querySelector("span") ?? element;
          return words.scrollWidth - words.clientWidth;
        }),
        `the bar's code is cut at ${width}px`,
      ).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`admin-bar-title-${width}.png`) });
      await page.locator("[data-detail-body]").evaluate((body) => body.scrollTo({ top: 0 }));
    }

    // A Member who isn't the one to take the next step reads whose step it is (#718).
    await member.page.setViewportSize({ width: 1440, height: 900 });
    await member.page.goto(`/requests/${working}`);
    await expect(bar(member.page)).toContainText("Ada to mark it Done");
    await expect(bar(member.page).getByRole("button", { name: "Mark Done", exact: true })).toHaveCount(0);
    await member.page.screenshot({ path: info.outputPath("member-1440.png") });
    // #696 (P7): the line is never cut, whoever it names. In the bar a long one takes a second line; below the
    // 1080px dock width it leaves the bar and reads in full under the title.
    await withE2EDatabase(
      (sql) => sql`update profiles set full_name = 'Adaeze Oluwaseun Okafor-Bartholomew' where id = ${admin.id}`,
    );
    const waiting = "Adaeze to mark it Done";
    await member.page.reload();
    const inBar = bar(member.page).getByText(waiting, { exact: true });
    await expect(inBar).toBeVisible();
    expect(
      await inBar.evaluate((line) => line.scrollWidth - line.clientWidth),
      "the bar's waiting line is cut at 1440px",
    ).toBeLessThanOrEqual(0);
    await expect(inBar).not.toHaveAttribute("title");
    const barHeight = (await bar(member.page).boundingBox())!.height;
    await member.page.screenshot({ path: info.outputPath("member-waiting-1440.png") });
    await member.page.setViewportSize({ width: 1024, height: 900 });
    await expect(inBar).toBeHidden();
    const underTitle = member.page.getByRole("main").getByText(waiting, { exact: true }).filter({ visible: true });
    await expect(underTitle).toBeInViewport({ ratio: 1 });
    expect(
      await underTitle.evaluate((line) => line.scrollWidth - line.clientWidth),
      "the waiting line under the title is cut at 1024px",
    ).toBeLessThanOrEqual(0);
    expect((await bar(member.page).boundingBox())!.height, "the bar keeps its height").toBe(barHeight);
    await member.page.screenshot({ path: info.outputPath("member-waiting-1024.png") });

    // A Viewer: what the Request waits on, the comment box (#661), and no action or sentence about their role (#718).
    await viewer.page.setViewportSize({ width: 1440, height: 900 });
    await viewer.page.goto(`/requests/${newer}`);
    await expect(bar(viewer.page)).toContainText("Needs a PRD or brief from Adaeze");
    await expect(viewer.page.getByRole("main")).not.toContainText("You can comment but not change this Request.");
    await expect(bar(viewer.page).getByRole("button", { name: "Pick up", exact: true })).toHaveCount(0);
    await expect(viewer.page.getByRole("combobox", { name: "Comment" })).toBeVisible();
    await expect(panel(viewer.page).getByRole("combobox", { name: /^Priority: / })).toHaveCount(0);
    await viewer.page.screenshot({ path: info.outputPath("viewer-1440.png") });
  } finally {
    await team.close();
  }
});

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
      [admin, "noResult", { button: "Close without a result", shows: "Close" }],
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
        // Add PRD or brief shortens before the code is cut; its name stays whole.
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
