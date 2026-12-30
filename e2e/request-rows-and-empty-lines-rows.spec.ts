import { expect, test, type Locator, type Page } from "./helpers/test";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import {
  dropReleasedRequest,
  LOCAL_DATABASE,
  LONG_TITLE,
  row,
  SCHEMES,
  scheme,
  seed,
  seedCrowdedRows,
  shot,
} from "./request-rows-and-empty-lines-fixtures";
import {
  borderedChips,
  escape,
  previewedTint,
  showRequester,
  textContrast,
} from "./request-rows-and-empty-lines-checks";

/**
 * Build 5.3 of #256 (#274): Request rows, the status menu (#717), empty lines and toolbar menus, driven as a person would.
 * Spec #715 (#716): rows put the title first and draw no bordered chip; one-line rows at 768, 1024 and 1440 with the
 * preview folded overlap nothing (A22); Triage rows keep their signals whole while the Requester, the Project or the
 * labels can give way, clamp a 170-character title at two lines, draw a dashed circle for nobody, and tell the
 * previewed row from a hovered one. A25 selected rows and the active Project keep their colours; A28 menu icons; A213
 * priority at every status, changeable only while Open; A228 greyed statuses say why; property text is at least 11px
 * and "Needs a PRD or brief" passes contrast in light and dark; phone titles take two lines; a slow tap shows it is
 * working. A224 each pill's own empty line; A215 chips and the match bar only for added filters, and Clear all
 * keeps the page's Project; A226 and A227 the Display and Add filter popovers.
 */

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

    // Spec #715 (#716): one-line rows, the preview folded. A22: nothing on a row overlaps (the code, the glyphs, the
    // title and each property), property text is at least 11px, and no row draws a bordered chip.
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const colorScheme of SCHEMES) {
        await page.goto("/");
        await scheme(page, colorScheme);
        await expect(open).toBeVisible();
        // The stored fold reaches the rows only once the list has hydrated; read which rows it shows after that.
        await expect(page.locator('[data-slot="request-workspace-keyboard"][data-ready="true"]')).toHaveCount(1);
        await expect(open).toHaveAttribute("data-compact-row", "true");
        await showRequester(page);
        // Every row's visible parts, laid out side by side and inside the row. The right-hand cluster clips what
        // outgrows it at its start, so each of its parts counts only where the cluster shows it.
        const crowding = await page.locator("[data-request-grid] [data-compact-row]").evaluateAll((rows) =>
          rows.flatMap((element) => {
            const content = element.querySelector<HTMLElement>('[role="gridcell"]:last-child')!;
            const cluster = content.querySelector<HTMLElement>(":scope > div")?.getBoundingClientRect();
            const shown = (part: HTMLElement) => {
              const box = part.getBoundingClientRect();
              if (!cluster || part.parentElement === content) return box;
              const left = Math.max(box.left, cluster.left);
              const right = Math.min(box.right, cluster.right);
              return new DOMRect(left, box.top, Math.max(0, right - left), box.height);
            };
            const boxes = [
              // The code, the glyphs and the title, then each part of the right-hand cluster.
              ...content.querySelectorAll<HTMLElement>(":scope > :not(div), :scope > div > *"),
            ]
              .map((part) => [part, shown(part)] as const)
              .filter(([, box]) => box.width > 0.5);
            const name = element.getAttribute("data-grid-row");
            const edge = element.getBoundingClientRect();
            // The Project and the labels shorten before a signal is cut.
            const giving = [
              ...content.querySelectorAll<HTMLElement>(
                ":scope > div > :is([data-row-property='requester'], [data-row-property='project'], [data-row-property='requestType'])",
              ),
            ].some((part) => part.getBoundingClientRect().width > 0.5);
            const cutSignals = [
              ...content.querySelectorAll<HTMLElement>(
                ":scope > div > :is([data-row-property='follow-up-of'], [data-row-property='follow-ups'], [data-row-property='needs-prd'], [data-row-property='concerns'], [data-row-property='due'])",
              ),
            ].filter((signal) => cluster && signal.getBoundingClientRect().left < cluster.left - 0.5);
            return [
              ...(giving
                ? cutSignals.map((signal) => `${name}: ${signal.textContent} cut while others can give way`)
                : []),
              ...boxes.flatMap(([a, boxA], index) =>
                boxes
                  .slice(index + 1)
                  .filter(
                    ([, boxB]) =>
                      boxA.left < boxB.right - 0.5 &&
                      boxB.left < boxA.right - 0.5 &&
                      boxA.top < boxB.bottom - 0.5 &&
                      boxB.top < boxA.bottom - 0.5,
                  )
                  .map(([b]) => `${name}: ${a.textContent || a.tagName} over ${b.textContent || b.tagName}`),
              ),
              ...boxes
                .filter(([, box]) => box.right > edge.right + 0.5)
                .map(([part]) => `${name}: ${part.textContent} past the row's end`),
            ];
          }),
        );
        expect(crowding, `one-line rows crowd at ${width} ${colorScheme}`).toEqual([]);
        expect(await borderedChips(page), `bordered chips on one-line rows at ${width} ${colorScheme}`).toEqual([]);
        const project = open.locator('[data-row-property="project"] button');
        if (await project.isVisible())
          expect(
            Number.parseFloat(await project.evaluate((element) => getComputedStyle(element).fontSize)),
          ).toBeGreaterThanOrEqual(11);

        // "Needs a PRD or brief" is a word in the warning ink, and passes AA for its small text in both themes.
        const needsPrd = row(page, seeded.needsPrd).locator('[data-row-property="needs-prd"]');
        await expect(needsPrd).toHaveText("Needs a PRD or brief");
        expect(await textContrast(needsPrd), `Needs a PRD contrast at ${width} ${colorScheme}`).toBeGreaterThanOrEqual(
          4.5,
        );
        await shot(page, info, `list-${width}-${colorScheme}`);
      }
    }

    // Triage rows show beside an open preview (and on a list too narrow for one), so this tab, in the same session,
    // doesn't take the folded preview this test's own tab is given.
    const triageTab = await page.context().newPage();
    await triageTab.addInitScript(() => window.localStorage.removeItem("lane:request-preview"));
    for (const width of [390, 768, 1024, 1440]) {
      await triageTab.setViewportSize({ width, height: 900 });
      for (const colorScheme of SCHEMES) {
        await triageTab.goto("/");
        await scheme(triageTab, colorScheme);
        const triageRow = row(triageTab, seeded.open);
        await expect(triageRow).toHaveAttribute("data-triage-row", "");
        await expect(triageTab.locator('[data-slot="request-workspace-keyboard"][data-ready="true"]')).toHaveCount(1);
        // Every give-way part has text to give: the Requester too.
        await showRequester(triageTab);
        expect(await borderedChips(triageTab), `bordered chips on Triage rows at ${width} ${colorScheme}`).toEqual([]);

        // Spec #715: blocked, concerns and due keep their words, and Follow-up of and the fold stay whole and on the
        // line, while the Requester, the Project or the labels still have text to give. #696: once they have none, a
        // signal is whole or off the line, never a stub. The follow-up shows twice: under the Request it follows up,
        // and in its own place.
        await expect(row(triageTab, crowded.followUp).first()).toHaveAttribute("data-triage-row", "");
        const cut = await triageTab.locator("[data-triage-row] [data-row-meta]").evaluateAll((lines) =>
          lines.flatMap((line) => {
            const kinds = ["follow-up-of", "follow-ups", "needs-prd", "concerns", "due"];
            const signals = [...line.querySelectorAll<HTMLElement>("[data-row-property]")].filter((part) =>
              kinds.includes(part.dataset.rowProperty!),
            );
            if (!signals.length) return [];
            // The signals' own shelf, and the line's middle around it with the parts that give way.
            const shelf = signals[0].parentElement!.getBoundingClientRect();
            const middle = signals[0].parentElement!.parentElement!;
            const edge = middle.getBoundingClientRect();
            const giving = [...middle.children]
              .filter((part) =>
                ["requester", "project", "requestType"].includes(part.getAttribute("data-row-property")!),
              )
              .some((part) => part.getBoundingClientRect().width > 0.5);
            return signals.flatMap((signal) => {
              const box = signal.getBoundingClientRect();
              const off = box.top >= shelf.bottom - 0.5;
              const stub = !off && box.right > edge.right + 0.5;
              if (stub) return [`${signal.textContent}: a stub, ending at ${box.right} past the line's ${edge.right}`];
              return giving && off ? [`${signal.textContent}: off the line`] : [];
            });
          }),
        );
        expect(cut, `signals cut at ${width} in ${colorScheme}`).toEqual([]);
        // The fold is a control, so it takes a click.
        const fold = row(triageTab, crowded.original).locator('[data-row-property="follow-ups"]');
        await fold.click({ trial: true });
        if (LOCAL_DATABASE)
          await expect(row(triageTab, crowded.original).locator('[data-row-property="due"]')).toHaveText(
            "Due in 2 days",
          );

        // The 170-character title takes two lines, then is cut, with no tooltip; the row's name reads it whole.
        const longRow = row(triageTab, crowded.long);
        const longTitle = longRow.locator("a[data-request-title]");
        await expect(longTitle).toHaveText(LONG_TITLE);
        await expect(longTitle).not.toHaveAttribute("title", /.*/);
        await expect(longRow).toHaveAccessibleName(new RegExp(`^LAN-\\d+, ${escape(LONG_TITLE)}\\. `));
        const clamp = await longTitle.evaluate((element) => ({
          lines: element.clientHeight / Number.parseFloat(getComputedStyle(element).lineHeight),
          cut: element.scrollHeight > element.clientHeight + 0.5,
        }));
        expect(Math.round(clamp.lines), `the long title's lines at ${width}`).toBe(2);
        expect(clamp.cut, `the long title is cut at ${width}`).toBe(true);
        // Nobody is assigned: a dashed circle in the avatar's place, and one avatar on every other row.
        await expect(longRow.locator('[data-row-property="pickedUpBy"] [data-nobody]')).toHaveCSS(
          "border-top-style",
          "dashed",
        );
        // The avatar is drawn, not read: the assignee is in the button's and the row's names.
        await expect(triageRow.locator("[role='img']")).toHaveCount(1);

        // #693: the previewed row is told from a hovered one, and keeps its tint hovered and checked.
        if (width === 1440) await previewedTint(triageTab, row(triageTab, crowded.long), triageRow);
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
    await expect(openStatuses.getByRole("menuitemradio", { name: /^Done/ })).toHaveAccessibleDescription(
      "Pick it up first",
    );
    await expect(openStatuses.getByRole("menuitemradio", { name: /^Measuring/ })).toHaveAccessibleDescription(
      "Record the release first",
    );
    await expect(openStatuses.getByRole("menuitemradio", { name: /^Closed/ })).toHaveAccessibleDescription(
      "Record the result once it’s Measuring",
    );
    await shot(page, info, "row-menu-status-reasons");
    await closeMenus(page);
    const doneStatuses = await openStatusMenu(page, row(page, seeded.done));
    for (const earlier of ["Open", "In progress"])
      await expect(
        doneStatuses.getByRole("menuitemradio", { name: new RegExp(`^${earlier} Requests`) }),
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
