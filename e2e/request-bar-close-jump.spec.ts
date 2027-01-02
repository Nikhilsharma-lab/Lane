/**
 * #699 (R2): on a Measuring Request, the bar offers the Requester Close Request only once the result is due. Before
 * then it says the day it opens. Pressing the bar's Close Request scrolls the reading column to the step's button after
 * the Activity stream (#721) and opens its form: the frame around the column doesn't move, so the bar and the beta note
 * stay on screen. On a phone the column grows with the page and the page's scroll area (bar included) is what scrolls;
 * the frame around it still doesn't move.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { dropRequests, measuring } from "./request-bar-fixtures";
import { activitySection, journeyPopup } from "./helpers/journey";
import { createRoleWorkspace, hydrated } from "./helpers/role-workspace";

// Release history is immutable, so a released Request outlives its workspace's delete; the spec drops its own first,
// with the rows that hang off them (the guard's switch turns their cascades off too).
test.skip(
  process.env.LANE_E2E_LOCAL_DATABASE !== "1",
  "deletes released Requests past their guard: a local lane_test_* database only",
);

const strip = (page: Page) => page.getByRole("main").locator('[data-slot="page-strip"]');

const betaNote = (page: Page) => page.getByRole("region", { name: "Beta", exact: true });

/**
 * Scroll positions: the frame (the page pane and every box around it, up to the document), the boxes inside the pane
 * that hold the column, and the column itself.
 */
const scrolls = (page: Page) =>
  page.evaluate(() => {
    const column = document.querySelector<HTMLElement>("main [data-detail-body]")!;
    const pane = column.closest("main")!;
    const frame: number[] = [];
    const between: number[] = [];
    for (let node = column.parentElement; node; node = node.parentElement)
      (pane.contains(node) && node !== pane ? between : frame).push(node.scrollTop, node.scrollLeft);
    return { frame, between, column: column.scrollTop };
  });
const top = async (page: Page) => ({
  bar: (await strip(page).boundingBox())!.y,
  note: (await betaNote(page).boundingBox())!.y,
});

test("the bar says when Close Request opens, and its jump scrolls only the column (#699)", async ({ browser }) => {
  test.setTimeout(240_000);
  const team = await createRoleWorkspace(browser, "Close Jump", ["admin"]);
  const { page, id: requesterId } = team.people.admin;
  try {
    const due = await measuring(team.orgId, requesterId, "Checkout asks for the card again", -2);
    const early = await measuring(team.orgId, requesterId, "Saved cards vanish", 5);

    await test.step("before the result is due: the day it opens, and no button", async () => {
      await page.goto(`/requests/${early.id}`);
      const opens = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
        .format(new Date(`${early.dueDate}T00:00:00Z`))
        .replace(/ \d{4}$/, "");
      await expect(strip(page).getByText(new RegExp(`^Close opens on ${opens}`))).toBeVisible();
      await expect(strip(page).getByRole("button", { name: "Close Request", exact: true })).toHaveCount(0);
      // #721: the step after the stream shows no greyed Close Request and no "Opens on" of its own.
      await expect(activitySection(page).getByRole("button", { name: "Close Request", exact: true })).toHaveCount(0);
      await expect(activitySection(page)).not.toContainText("Opens on");
    });

    for (const width of [1440, 768, 390]) {
      await test.step(`once it is due, at ${width}: the jump moves the column alone`, async () => {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(`/requests/${due.id}`);
        // The journey's reads have arrived, so the jump finds the step's own Close Request after the stream (#721).
        await expect(activitySection(page).locator('[data-journey-action="close"]')).toHaveCount(1);
        const jump = strip(page).getByRole("button", { name: "Close Request", exact: true });
        await hydrated(jump);
        const before = await scrolls(page);
        const shownBefore = await top(page);

        await jump.click();
        await expect(journeyPopup(page, "Close Request")).toBeVisible();
        const after = await scrolls(page);
        expect(after.frame, "the frame around the pane keeps its scroll").toEqual(before.frame);
        expect((await top(page)).note, "the beta note stays").toBe(shownBefore.note);
        if (width >= 640) {
          // The column scrolls on its own: it moved, and nothing around it did, so the bar stays where it was.
          expect(after.column).toBeGreaterThan(before.column);
          expect(after.between).toEqual(before.between);
          expect((await top(page)).bar, "the bar stays").toBe(shownBefore.bar);
        } else {
          // A phone's column grows with the page: the pane's scroll area moved instead.
          expect(after.between).not.toEqual(before.between);
        }
        await page.keyboard.press("Escape");
        await expect(journeyPopup(page, "Close Request")).toHaveCount(0);
      });
    }
  } finally {
    await dropRequests(team.orgId);
    await team.close();
  }
});
