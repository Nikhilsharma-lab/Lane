/**
 * #700 (L5, L6, P4, R6): on touch, small controls keep the size they show and take a tap across the touch target (the
 * theme's device rule, 44px), the pattern of #631. Where two controls sat closer than that, touch opens the gap
 * between them, so neither takes a tap meant for the other (Nikhil's call on #700). With a mouse nothing moves and
 * nothing reaches past what it draws. A tap leaves no hover fill behind.
 */
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, hydrated, seedComment, seedRoleRequest } from "./helpers/role-workspace";
import { signInTestUser, type TestUser } from "./helpers/test-user";

/** Just inside the edges of a 44px target around a control's centre. */
const REACH = 21;
const EDGES = [
  [-REACH, 0],
  [REACH, 0],
  [0, -REACH],
  [0, REACH],
] as const;

/** Where a press `dx`, `dy` from the control's centre lands: true when on the control. */
const lands = (control: Locator, dx: number, dy: number) =>
  control.evaluate(
    (node, [x, y]) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2 + x, box.top + box.height / 2 + y);
      return !!hit && (hit === node || node.contains(hit));
    },
    [dx, dy],
  );

/**
 * The other controls in `scope` that the 44px square around the control's centre reaches into: none, once touch has
 * opened the gaps. A control that lies over another's drawn box would take that one's taps.
 */
const reachedInto = async (control: Locator, scope: Locator) =>
  control.evaluate(
    (node, [container, half]) => {
      const box = node.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      const target = {
        left: Math.min(box.left, x - half),
        right: Math.max(box.right, x + half),
        top: Math.min(box.top, y - half),
        bottom: Math.max(box.bottom, y + half),
      };
      return [...container!.querySelectorAll("a[href], button, [role=checkbox]")]
        .filter((other) => other !== node && !other.contains(node) && !node.contains(other))
        .filter((other) => {
          const them = other.getBoundingClientRect();
          return (
            them.width > 0 &&
            them.left < target.right - 0.5 &&
            them.right > target.left + 0.5 &&
            them.top < target.bottom - 0.5 &&
            them.bottom > target.top + 0.5
          );
        })
        .map((other) => other.getAttribute("aria-label") ?? other.textContent?.trim() ?? other.tagName);
    },
    [await scope.elementHandle(), REACH + 1] as const,
  );

async function takesTheTouchTarget(control: Locator, name: string, scope?: Locator) {
  await expect(control).toBeVisible();
  for (const [dx, dy] of EDGES)
    expect(await lands(control, dx, dy), `${name}: a press ${dx}, ${dy} from its centre`).toBe(true);
  if (scope) expect(await reachedInto(control, scope), `${name} reaches into no other control`).toEqual([]);
}

/** With a mouse a press just past the control's drawn edge is not on it. */
async function takesOnlyItsBox(control: Locator, name: string) {
  const box = (await control.boundingBox())!;
  for (const [dx, dy] of [
    [-(box.width / 2 + 1), 0],
    [box.width / 2 + 1, 0],
  ])
    expect(await lands(control, dx, dy), `${name}: a press ${dx}, ${dy} from its centre`).toBe(false);
}

async function signedIn(context: BrowserContext, person: TestUser, orgId: string, path: string): Promise<Page> {
  const page = await context.newPage();
  await signInTestUser(page, person, orgId);
  await page.goto(path);
  return page;
}

const rowOf = (page: Page, id: string) => page.getByRole("main").locator(`[role=row][data-request-id="${id}"]`);

/** A row's checkbox, status and priority glyphs, and assignee. */
const rowControls = (row: Locator) => ({
  checkbox: row.getByRole("checkbox"),
  status: row.locator("button[data-status]"),
  priority: row.locator("button[data-priority]"),
  assignee: row.getByRole("button", { name: /^Assignee:/ }),
});

test("on touch, the row's controls, a popup's Close and the comment count each take a tap across the touch target (#700)", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const team = await createRoleWorkspace(browser, "Touch Targets", ["admin"]);
  const { admin } = team.people;
  try {
    const id = await seedRoleRequest(team.orgId, admin, "Saved cards vanish");
    await withE2EDatabase((sql) => sql`update requests set assigned_to = ${admin.id} where id = ${id}`);
    // #719: the meta line draws its comment count only when there are comments.
    await seedComment(id, admin, "Seen on iOS too.");

    await test.step("390, touch: the Triage row", async () => {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      try {
        const page = await signedIn(context, admin, team.orgId, "/");
        const row = rowOf(page, id);
        await hydrated(row);
        for (const [name, control] of Object.entries(rowControls(row))) await takesTheTouchTarget(control, name, row);

        // R6: the meta line's jump to the comments (#719).
        await page.goto(`/requests/${id}`);
        const jump = page.getByRole("main").locator("[data-detail-conversation-jump]");
        await hydrated(jump);
        await takesTheTouchTarget(jump, "1 comment");
      } finally {
        await context.close();
      }
    });

    await test.step("1440, touch, the preview folded: the line row", async () => {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        hasTouch: true,
        isMobile: true,
      });
      await context.addInitScript(() => localStorage.setItem("lane:request-preview", "folded"));
      try {
        const page = await signedIn(context, admin, team.orgId, "/");
        const row = rowOf(page, id);
        await hydrated(row);
        await expect(row).toHaveAttribute("data-compact-row", "true");
        for (const [name, control] of Object.entries(rowControls(row))) await takesTheTouchTarget(control, name, row);
      } finally {
        await context.close();
      }
    });

    await test.step("1024, touch: a popup's Close, in both of the dialog's layouts", async () => {
      const context = await browser.newContext({
        viewport: { width: 1024, height: 768 },
        hasTouch: true,
        isMobile: true,
      });
      try {
        const page = await signedIn(context, admin, team.orgId, "/");
        await hydrated(rowOf(page, id));
        await page.locator("#lane-main").focus();
        await page.keyboard.press("?");
        const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts", exact: true });
        await expect(shortcuts).toBeVisible();
        await takesTheTouchTarget(shortcuts.getByRole("button", { name: "Close dialog" }), "Keyboard shortcuts' Close");
        await page.keyboard.press("Escape");
        await expect(shortcuts).toHaveCount(0);

        await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
        await page
          .locator('[role="row"][data-grid-row="g:status:open"]')
          .getByRole("link", { name: "New Request" })
          .click();
        const composer = page.getByRole("dialog", { name: "New Request", exact: true });
        await expect(composer).toBeVisible();
        await takesTheTouchTarget(composer.getByRole("button", { name: "Close dialog" }), "New Request's Close");
      } finally {
        await context.close();
      }
    });

    await test.step("1440, mouse: every control takes only its own box", async () => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      try {
        const page = await signedIn(context, admin, team.orgId, "/");
        const row = rowOf(page, id);
        await hydrated(row);
        const { status, priority } = rowControls(row);
        await takesOnlyItsBox(status, "status");
        await takesOnlyItsBox(priority, "priority");
        // The glyphs sit as they did: 6px apart on the Triage row's meta line.
        const [a, b] = [(await status.boundingBox())!, (await priority.boundingBox())!];
        expect(b.x - (a.x + a.width)).toBeCloseTo(6, 0);

        // L10: Status and Priority are single choices, so their menus' items are radios, the current one checked.
        for (const [glyph, menu, current] of [
          [status, "Request status", /^Open/],
          [priority, "Request priority", /^No priority/],
        ] as const) {
          await glyph.click();
          const choices = page.getByRole("menu", { name: menu, exact: true });
          await expect(choices).toBeVisible();
          await expect(choices.getByRole("menuitemcheckbox")).toHaveCount(0);
          await expect(choices.getByRole("menuitemradio", { checked: true })).toHaveText(current);
          expect(await choices.getByRole("menuitemradio").count()).toBeGreaterThan(1);
          await page.keyboard.press("Escape");
          await expect(choices).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    });
  } finally {
    await team.close();
  }
});

test("on touch, a tapped row or group header keeps no hover fill (#700, L5)", async ({ browser }) => {
  test.setTimeout(120_000);
  const team = await createRoleWorkspace(browser, "Touch Hover", ["admin"]);
  const { admin } = team.people;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const id = await seedRoleRequest(team.orgId, admin, "Saved cards vanish");
    const page = await signedIn(context, admin, team.orgId, "/");
    const row = rowOf(page, id);
    await hydrated(row);
    const fill = (target: Locator) => target.evaluate((node) => getComputedStyle(node).backgroundColor);

    expect(await page.evaluate(() => matchMedia("(hover: hover)").matches), "a touch screen doesn't hover").toBe(false);
    /** A phone follows a tap with the mouse events old pages expect, so what was tapped is left under :hover. */
    const tapAt = async (target: Locator, x: number, y: number) => {
      const box = (await target.boundingBox())!;
      await target.tap({ position: { x, y } });
      await page.mouse.move(box.x + x, box.y + y);
    };
    const hovered = (target: Locator) => target.evaluate((node) => node.matches(":hover"));

    // A tapped row opens its Request; back on the list, the finger's last place still hovers the row.
    const resting = await fill(row);
    const box = (await row.boundingBox())!;
    await tapAt(row, box.width - 80, box.height - 16);
    await expect(page).toHaveURL(new RegExp(`/requests/${id}`));
    await page.goBack();
    await expect(row).toBeVisible();
    await expect(row).not.toHaveAttribute("data-pressed", /.*/);
    await page.mouse.move(box.x + box.width - 80, box.y + box.height - 16);
    expect(await hovered(row), "the row is under :hover").toBe(true);
    expect(await fill(row), "the row after a tap").toBe(resting);

    const header = page.getByRole("main").locator("[role=row][aria-level='1'] button").first();
    const headerResting = await fill(header);
    const headerBox = (await header.boundingBox())!;
    await tapAt(header, headerBox.width / 2, headerBox.height / 2);
    expect(await hovered(header), "the header is under :hover").toBe(true);
    expect(await fill(header), "the group header after a tap").toBe(headerResting);
  } finally {
    await context.close();
    await team.close();
  }
});
