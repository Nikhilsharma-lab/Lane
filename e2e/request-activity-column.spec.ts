import { expect, test, type Locator, type Page } from "./helpers/test";

import { withE2EDatabase } from "./helpers/database";
import { activitySection, streamRows } from "./helpers/journey";
import { createRoleWorkspace, hydrated, seedComment, seedRoleRequest } from "./helpers/role-workspace";

// Spec #715 (#721), stories 75 to 77: the comment box is pinned to the reading column's foot at 640px and wider, so it
// stays in reach while the brief scrolls. Below 640px it is sticky inside Activity: out of the way while the brief is
// read, at the screen's foot once Activity is in view. Focused on a phone it rides above the keyboard.

const PROBLEM = Array.from(
  { length: 12 },
  (_, index) =>
    `Paragraph ${index + 1}: returning customers give up when checkout asks for their card again, and support hears about it every day.`,
).join("\n\n");

/** A phone keyboard as #505's walk measured it. */
const KEYBOARD = 336;

/** Chromium has no on-screen keyboard: a stand-in visual viewport shrinks as one would, over a page that keeps its size. */
function standInKeyboard() {
  let covered = 0;
  const events = new EventTarget();
  const viewport = {
    get width() {
      return document.documentElement.clientWidth;
    },
    get height() {
      return document.documentElement.clientHeight - covered;
    },
    offsetTop: 0,
    offsetLeft: 0,
    pageTop: 0,
    pageLeft: 0,
    scale: 1,
    onresize: null,
    onscroll: null,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  };
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  Object.assign(window, {
    __keyboard(px: number) {
      covered = px;
      events.dispatchEvent(new Event("resize"));
    },
  });
}

/** The box and the foot of what scrolls it (the column, or on a phone the page), read in one frame. */
const geometry = (dock: Locator) =>
  dock.evaluate((element) => {
    let scroller = element.parentElement;
    while (scroller) {
      const { overflowY } = getComputedStyle(scroller);
      if ((overflowY === "auto" || overflowY === "scroll") && scroller.scrollHeight > scroller.clientHeight) break;
      scroller = scroller.parentElement;
    }
    const box = element.getBoundingClientRect();
    const foot = Math.min(scroller ? scroller.getBoundingClientRect().bottom : innerHeight, innerHeight);
    const heading = document.querySelector("main #activity-heading")!.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, foot, headingTop: heading.top };
  });

async function open(page: Page, id: string) {
  await page.goto(`/requests/${id}`);
  const main = page.getByRole("main");
  // A saved comment: only the loaded stream draws it, not the skeleton.
  await expect(streamRows(main).filter({ hasText: "Comment 8 on the checkout." })).toBeVisible({ timeout: 30_000 });
  return main.locator("[data-comment-dock]");
}

test("#721: the comment box is pinned to the column's foot at 1440 and 640, and sticky inside Activity at 639 and 390, above the keyboard", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const team = await createRoleWorkspace(browser, "Activity column", ["admin"]);
  try {
    const { admin } = team.people;
    const id = await seedRoleRequest(team.orgId, admin, "Saved cards survive a failed payment", { prd: true });
    // A brief taller than the window: the problem (which folds) and the record's written answers (which don't).
    await withE2EDatabase(
      (sql) =>
        sql`update requests set description = ${PROBLEM}, affected_people = ${PROBLEM}, desired_change = ${PROBLEM} where id = ${id}`,
    );
    for (let n = 1; n <= 8; n++) await seedComment(id, admin, `Comment ${n} on the checkout.`);

    // 1440: while the brief is read, the box rests at the column's foot.
    const page = admin.page;
    await page.setViewportSize({ width: 1440, height: 900 });
    let dock = await open(page, id);
    let shown = await geometry(dock);
    expect(shown.headingTop).toBeGreaterThan(shown.foot);
    expect(Math.abs(shown.bottom - shown.foot), JSON.stringify(shown)).toBeLessThanOrEqual(1);
    await page
      .getByRole("main")
      .locator("[data-detail-body]")
      .evaluate((body) => body.scrollBy(0, 400));
    shown = await geometry(dock);
    expect(Math.abs(shown.bottom - shown.foot)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath("pinned-1440.png") });
    // The phone below starts from the browser state the 1440 page leaves, before the narrower windows below.
    const signedIn = await page.context().storageState();

    // 640 is the first width that pins it, and its column scrolls under it; 639 holds it inside Activity, out of the
    // way while the brief is read.
    await page.setViewportSize({ width: 640, height: 900 });
    dock = await open(page, id);
    shown = await geometry(dock);
    expect(shown.headingTop).toBeGreaterThan(shown.foot);
    expect(Math.abs(shown.bottom - shown.foot), `640: ${JSON.stringify(shown)}`).toBeLessThanOrEqual(1);
    const heading = shown.headingTop;
    await page
      .getByRole("main")
      .locator("[data-detail-body]")
      .evaluate((body) => body.scrollBy(0, 400));
    shown = await geometry(dock);
    expect(shown.headingTop, "640: the column scrolls").toBeLessThan(heading - 300);
    expect(Math.abs(shown.bottom - shown.foot)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 639, height: 900 });
    dock = await open(page, id);
    shown = await geometry(dock);
    expect(shown.top, `639: ${JSON.stringify(shown)}`).toBeGreaterThanOrEqual(shown.foot);

    // 390: out of the way while the brief is read, at the screen's foot once Activity is in view.
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      storageState: signedIn,
    });
    const small = await phone.newPage();
    await small.addInitScript(standInKeyboard);
    try {
      dock = await open(small, id);
      shown = await geometry(dock);
      expect(shown.top).toBeGreaterThanOrEqual(shown.foot);
      await activitySection(small.getByRole("main"))
        .getByRole("heading", { name: "Activity", exact: true })
        .evaluate((heading) => heading.scrollIntoView({ block: "start" }));
      shown = await geometry(dock);
      await small.screenshot({ path: test.info().outputPath("sticky-390.png") });
      expect(Math.abs(shown.bottom - shown.foot), JSON.stringify(shown)).toBeLessThanOrEqual(1);

      // Focused, the box rides above the keyboard.
      const field = dock.getByRole("combobox", { name: "Comment" });
      await hydrated(field);
      await field.focus();
      await small.evaluate(
        (px) => (window as unknown as { __keyboard: (px: number) => void }).__keyboard(px),
        KEYBOARD,
      );
      await expect.poll(async () => Math.round((await geometry(dock)).bottom)).toBe(Math.round(shown.foot - KEYBOARD));
      await small.screenshot({ path: test.info().outputPath("keyboard-390.png") });
    } finally {
      await phone.close();
    }
  } finally {
    await team.close();
  }
});
