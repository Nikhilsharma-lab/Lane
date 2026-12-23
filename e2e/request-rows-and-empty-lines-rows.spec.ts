import { expect, test, type Locator, type Page } from "./helpers/test";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import {
  dropReleasedRequest,
  LOCAL_DATABASE,
  row,
  SCHEMES,
  scheme,
  seed,
  seedCrowdedRows,
  shot,
} from "./request-rows-and-empty-lines-fixtures";

/**
 * Build 5.3 of #256 (#274): Request rows, status pills, empty lines and toolbar menus, driven as a person would.
 * A22 chips never overlap at 768 and 1024; A25 selected rows and the active Project keep their colours; A28 menu
 * icons; A213 priority at every status, changeable only while Open; A228 greyed statuses say why; chip text is at
 * least 11px and the Needs a PRD badge passes contrast in light and dark; phone titles take two lines; a slow tap shows
 * it is working. A224 each pill's own empty line; A215 chips and the match bar only for added filters, and Clear all
 * keeps the page's Project; A226 and A227 the Display and Add filter popovers.
 */

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

/** WCAG contrast of an element's text over what is painted behind it (its see-through washes laid over the page). */
async function textContrast(target: Locator) {
  return target.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const rgba = (colour: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255] as const;
    };
    const layers: (readonly [number, number, number, number])[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const layer = rgba(getComputedStyle(node).backgroundColor);
      if (layer[3] > 0) layers.push(layer);
      if (layer[3] >= 1) break;
    }
    let base: [number, number, number] = [255, 255, 255];
    for (const [r, g, b, a] of layers.reverse())
      base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)];
    const [tr, tg, tb, ta] = rgba(getComputedStyle(element).color);
    const text = [tr * ta + base[0] * (1 - ta), tg * ta + base[1] * (1 - ta), tb * ta + base[2] * (1 - ta)];
    const luminance = (channels: number[]) =>
      channels
        .map((value) => {
          const c = value / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, c, index) => sum + c * [0.2126, 0.7152, 0.0722][index], 0);
    const [light, dark] = [luminance(text), luminance(base)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
  });
}

/** Escape closes one menu level at a time; press it until no menu is left. */
async function closeMenus(page: Page) {
  await expect(async () => {
    if (await page.getByRole("menu").count()) await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

async function openStatusMenu(page: Page, target: Locator) {
  await target.click({ button: "right", position: { x: 200, y: 10 } });
  const menu = page.getByRole("menu", { name: /^Request / });
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: "Status", exact: true }).click();
  return page.getByRole("menu", { name: "Status", exact: true });
}

test("rows read clearly at every width, in light and dark (#274)", async ({ page }, info) => {
  test.setTimeout(600_000);
  let owner: TestUser | undefined;
  let released: string | undefined;
  try {
    owner = await createTestUser("rows-read-clearly");
    const orgId = await provisionAndSignIn(page, owner, { name: "Rows Owner", workspaceName: "Rows read clearly" });
    const seeded = await seed(orgId, owner.id);
    const crowded = await seedCrowdedRows(orgId, owner.id, seeded.project);
    if (LOCAL_DATABASE) released = crowded.original;
    const open = row(page, seeded.open);
    // #636: these are the one-line rows, which the list shows with its preview folded on a wide list. A list too
    // narrow for the preview keeps Inbox triage's rows, which carry no labels; their meta line is checked instead.
    await page.addInitScript(() => window.localStorage.setItem("lane:request-preview", "folded"));

    // A22: the labels "+N" chip, the first label, the Project chip and the avatar never overlap, and chip text is at least 11px.
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of SCHEMES) {
        await page.goto("/");
        await scheme(page, colorScheme);
        await expect(open).toBeVisible();
        // The stored fold reaches the rows only once the list has hydrated; read which rows it shows after that.
        await expect(page.locator('[data-slot="request-workspace-keyboard"][data-ready="true"]')).toHaveCount(1);
        const oneLine = (await open.getAttribute("data-compact-row")) === "true";
        const labels = open.locator('[data-row-property="requestType"] [data-label-tag]');
        if (oneLine) {
          await expect(labels).toHaveCount(2);
          await expect(labels.last()).toHaveText("+2");
        } else await expect(open).toHaveAttribute("data-triage-row", "");
        const parts = [
          ...(oneLine ? [labels.first(), labels.last()] : [open.locator("[data-request-code]")]),
          open.locator('[data-row-property="project"] button'),
          open.locator('[data-row-property="pickedUpBy"] button'),
        ];
        // The stored fold reaches the rows once the page hydrates, so wait for the chips to settle into their layout.
        const laidOut = () => Promise.all(parts.map((part) => part.boundingBox()));
        await expect
          .poll(async () => (await laidOut()).every(Boolean), `every chip is laid out at ${width}`)
          .toBe(true);
        const boxes = await laidOut();
        for (let a = 0; a < boxes.length; a++)
          for (let b = a + 1; b < boxes.length; b++)
            expect(overlaps(boxes[a]!, boxes[b]!), `chips ${a} and ${b} overlap at ${width} ${colorScheme}`).toBe(
              false,
            );
        const rowBox = (await open.boundingBox())!;
        for (const box of boxes) expect(box!.x + box!.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5);
        for (const chip of [
          ...(oneLine ? [labels.last()] : []),
          open.locator('[data-row-property="project"] button > *'),
        ])
          expect(
            Number.parseFloat(await chip.evaluate((element) => getComputedStyle(element).fontSize)),
          ).toBeGreaterThanOrEqual(11);

        // The "Needs a PRD or brief" badge passes AA for its small text, in both themes.
        const needsPrdBadge = row(page, seeded.needsPrd).locator('[data-row-property="needs-prd"] > *');
        await expect(needsPrdBadge).toHaveText("Needs a PRD or brief");
        expect(
          await textContrast(needsPrdBadge),
          `Needs a PRD badge contrast at ${width} ${colorScheme}`,
        ).toBeGreaterThanOrEqual(4.5);
        await shot(page, info, `list-${width}-${colorScheme}`);
      }
    }

    // Inbox triage's meta line hides what spills out of it, so each pill on it must fit its height whole: a 20px line
    // once cut every pill's top and bottom border off. Triage rows show beside an open preview, so this tab, in the
    // same session, doesn't take the folded preview this test's own tab is given.
    const triageTab = await page.context().newPage();
    await triageTab.addInitScript(() => window.localStorage.removeItem("lane:request-preview"));
    for (const width of [768, 1024, 1440]) {
      await triageTab.setViewportSize({ width, height: 900 });
      for (const colorScheme of SCHEMES) {
        await triageTab.goto("/");
        await scheme(triageTab, colorScheme);
        const triageRow = row(triageTab, seeded.open);
        await expect(triageRow).toHaveAttribute("data-triage-row", "");
        // Every bordered box drawn on the line (the pills' outlines), as [its text, how far its top and bottom pass the
        // line's]. #696: a pill with no room on the line starts below it and isn't drawn.
        const outlines = await triageRow.locator("[data-row-meta]").evaluate((line) => {
          const bounds = line.getBoundingClientRect();
          return [...line.querySelectorAll("*")]
            .filter((element) => {
              const style = getComputedStyle(element);
              return (
                style.borderTopStyle !== "none" &&
                Number.parseFloat(style.borderTopWidth) > 0 &&
                element.getBoundingClientRect().top < bounds.bottom
              );
            })
            .map((element) => {
              const box = element.getBoundingClientRect();
              return [element.textContent, Math.max(0, bounds.top - box.top, box.bottom - bounds.bottom)] as const;
            });
        });
        expect(outlines.length, "the meta line shows the Project's pill").toBeGreaterThanOrEqual(1);
        expect(
          outlines.filter(([, cut]) => cut > 0.5),
          `pills cut off by the meta line at ${width} in ${colorScheme}`,
        ).toEqual([]);

        // #696 (L1, L2): a pill is drawn whole or not on the line. No box on any row's meta line holds less than its
        // words, and the due tag is on the line with all of its words. A long Project name still ends at its own
        // widest (its pill opens the whole name), which is not the line squeezing it.
        // The follow-up shows twice: under the Request it follows up, and in its own place.
        await expect(row(triageTab, crowded.followUp).first()).toHaveAttribute("data-triage-row", "");
        const stubs = await triageTab.locator("[data-triage-row] [data-row-meta]").evaluateAll((lines) =>
          lines.flatMap((line) =>
            [...line.querySelectorAll("*")]
              .filter((element) => {
                const cap = getComputedStyle(element).maxWidth;
                const widest = cap.endsWith("px") ? Number.parseFloat(cap) : Number.NaN;
                return (
                  element.textContent?.trim() &&
                  element.scrollWidth > element.clientWidth + 0.5 &&
                  !(element.clientWidth >= widest - 0.5)
                );
              })
              .map((element) => `${element.textContent} (${element.clientWidth} of ${element.scrollWidth}px)`),
          ),
        );
        expect(stubs, `pills shrunk to a stub at ${width} in ${colorScheme}`).toEqual([]);
        // The pill that folds its follow-ups is a control, so it is always on the line and takes a click.
        const fold = row(triageTab, crowded.original).locator('[data-row-property="follow-ups"]');
        await fold.click({ trial: true });
        if (LOCAL_DATABASE) {
          const dueTag = row(triageTab, crowded.original).locator('[data-row-property="due"]');
          await expect(dueTag).toHaveText("Due in 2 days");
          const dueBox = (await dueTag.boundingBox())!;
          const lineBox = (await row(triageTab, crowded.original).locator("[data-row-meta]").boundingBox())!;
          expect(overlaps(dueBox, lineBox), `the due tag is on the meta line at ${width}`).toBe(true);
          expect(dueBox.x + dueBox.width, `the due tag ends inside the meta line at ${width}`).toBeLessThanOrEqual(
            lineBox.x + lineBox.width + 0.5,
          );
        }
        await shot(triageTab, info, `triage-${width}-${colorScheme}`);
      }
    }
    await triageTab.close();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await scheme(page, "light");
    await expect(open).toBeVisible();

    // A213: every status shows its priority, No priority included; only the Open row's priority is a button.
    await expect(open.getByRole("button", { name: "Priority: No priority", exact: true })).toHaveCount(1);
    await expect(open.locator('svg[data-priority="none"] path')).toHaveAttribute("stroke-dasharray", /\d/);
    for (const [id, priority] of [
      [seeded.done, "high"],
      [seeded.inProgress, "medium"],
    ] as const) {
      await expect(row(page, id).locator(`svg[data-priority="${priority}"]`)).toBeVisible();
      await expect(row(page, id).getByRole("button", { name: /^Priority:/ })).toHaveCount(0);
    }

    // A28: Select, Open Request and Preview carry their own icons; the menu never falls back to "···".
    await open.click({ button: "right", position: { x: 200, y: 10 } });
    const rowMenu = page.getByRole("menu", { name: /^Request / });
    await expect(rowMenu).toBeVisible();
    for (const name of ["Select", "Open Request", "Preview"])
      await expect(
        rowMenu
          .getByRole("menuitem", { name: new RegExp(`^${name}`) })
          .locator("svg")
          .first(),
      ).toBeVisible();
    await expect(rowMenu.locator("svg.lucide-ellipsis, svg.lucide-more-horizontal")).toHaveCount(0);
    await shot(page, info, "row-menu");
    await page.keyboard.press("Escape");
    await expect(rowMenu).toHaveCount(0);

    // A228: greyed statuses name the step that comes first, or say Requests don't move back.
    const openStatuses = await openStatusMenu(page, open);
    await expect(openStatuses.getByRole("menuitemcheckbox", { name: /^Done/ })).toHaveAccessibleDescription(
      "Pick it up first",
    );
    await expect(openStatuses.getByRole("menuitemcheckbox", { name: /^Measuring/ })).toHaveAccessibleDescription(
      "Record the release first",
    );
    await expect(openStatuses.getByRole("menuitemcheckbox", { name: /^Closed/ })).toHaveAccessibleDescription(
      "Record the result once it’s Measuring",
    );
    await shot(page, info, "row-menu-status-reasons");
    await closeMenus(page);
    const doneStatuses = await openStatusMenu(page, row(page, seeded.done));
    for (const earlier of ["Open", "In progress"])
      await expect(
        doneStatuses.getByRole("menuitemcheckbox", { name: new RegExp(`^${earlier} Requests`) }),
      ).toHaveAccessibleDescription("Requests don’t move back");
    await closeMenus(page);

    // A25: a selected row keeps its Project dot's colour, and so does the sidebar's active Project.
    const dot = open.locator('[data-row-property="project"] [data-tone]');
    const colourOf = (target: Locator) => target.evaluate((element) => getComputedStyle(element).backgroundColor);
    const resting = await colourOf(dot);
    await open.getByRole("checkbox").check({ force: true });
    await expect(open).toHaveAttribute("aria-selected", "true");
    expect(await colourOf(dot)).toBe(resting);
    await page.goto(`/?project=${seeded.project}`);
    const sidebarProject = page.locator('a[aria-current="page"]').filter({ hasText: "Checkout and billing redesign" });
    await expect(sidebarProject).toBeVisible();
    expect(await colourOf(sidebarProject.locator("[data-tone]"))).toBe(resting);

    // A226: the Display popover's Properties heading matches the Group by label.
    await page.getByRole("button", { name: "Display", exact: true }).click();
    const display = page.getByRole("dialog", { name: "Display Requests" });
    const style = (target: Locator) =>
      target.evaluate((element) => {
        const s = getComputedStyle(element);
        return [s.fontSize, s.fontWeight, s.color].join(" ");
      });
    expect(await style(display.getByText("Properties", { exact: true }))).toBe(
      await style(display.locator("label").filter({ hasText: "Group by" })),
    );
    await shot(page, info, "display-popover");
    await page.keyboard.press("Escape");

    // A227: Add filter's Status menu fits its longest option.
    // The one on screen: just after a load, the streamed copy can still be in the page, hidden.
    await page.locator('[data-slot="requests-toolbar"] [data-filter-trigger]').filter({ visible: true }).click();
    const addFilter = page.getByRole("dialog", { name: "Add filter" });
    await addFilter.getByRole("menuitem", { name: /^Status/ }).click();
    const longestOption = addFilter.getByRole("menuitemradio", { name: /^Due soon or overdue/ });
    await expect(longestOption).toBeVisible();
    expect(
      await longestOption.evaluate((item) =>
        Array.from(item.querySelectorAll("span")).every((span) => span.scrollWidth <= span.clientWidth + 0.5),
      ),
    ).toBe(true);
    await shot(page, info, "add-filter-status");
    await page.keyboard.press("Escape");

    // Phones: titles wrap to two lines, then end in "…".
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const title = open.locator("a[data-request-title]");
    await expect(title).toBeVisible();
    const lines = await title.evaluate(
      (element) => element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight),
    );
    expect(Math.round(lines)).toBe(2);
    for (const colorScheme of SCHEMES) {
      await scheme(page, colorScheme);
      await shot(page, info, `phone-${colorScheme}`);
    }
  } finally {
    try {
      if (released) await dropReleasedRequest(released);
    } finally {
      if (owner) {
        await cleanupTestWorkspace(owner.id);
        await deleteTestUser(owner.id);
      }
    }
  }
});
