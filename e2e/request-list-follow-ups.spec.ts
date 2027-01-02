import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, e2eDatabase } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { streamedIn } from "./helpers/streamed";

/**
 * #564: a Follow-up Request shows in its own group with a "Follow-up of LAN-n" text button (a pill until spec #715),
 * and again, nested without it, under its Original Request. Each copy is its own row, at its own level; checking,
 * previewing and acting on either is the one Request. → and ← fold and unfold an original's follow-ups, and the fold
 * travels in the address. The button, or Go to LAN-n in the row's menu (#562), jumps to the original without opening
 * it.
 * #636: the preview follows focus between the copies, and its stepper counts each Request once.
 *
 * Seeded straight into the workspace, grouped by Status:
 *   Open:  F2 (follow-up of O2), F (follow-up of O, with G nested under it)
 *   Done:  O, then O/F, then O/F/G; 30 more Done; O2, past the group's first 25
 * Follow-ups copy their original's title, so O, F and G share one, as they would.
 */

const TITLE = "Checkout drops at the payment step";
const row = (page: Page, key: string) => page.locator(`[role="row"][data-grid-row="${key}"]`);
const focusedRow = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest<HTMLElement>("[data-grid-row]")?.dataset.gridRow ?? null);
const textButton = (page: Page, key: string, property: "follow-up-of" | "follow-ups") =>
  row(page, key).locator(`[data-row-property="${property}"]`);

type Seeded = Record<"o" | "f" | "g" | "o2" | "f2", { id: string; code: string }>;

async function seed(orgId: string, userId: string): Promise<Seeded> {
  const sql = e2eDatabase();
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const ids = { o: randomUUID(), f: randomUUID(), g: randomUUID(), o2: randomUUID(), f2: randomUUID() };
  const request = (id: string, title: string, status: "open" | "done", at: number, followUpOf: string | null) => ({
    id,
    org_id: orgId,
    title,
    description: "Seeded by request-list-follow-ups.spec.ts",
    status,
    created_by: userId,
    assigned_to: status === "open" ? null : userId,
    created_at: minutesAgo(at),
    follow_up_of: followUpOf,
  });
  try {
    // Originals first: a follow-up always comes after its Original Request.
    await sql`INSERT INTO requests ${sql([
      request(ids.o2, "Search hides archived Projects", "done", 300, null),
      request(ids.o, TITLE, "done", 100, null),
      ...Array.from({ length: 30 }, (_, index) =>
        request(randomUUID(), `Finished seeded ${String(index + 1).padStart(2, "0")}`, "done", 200 + index, null),
      ),
    ])}`;
    await sql`INSERT INTO requests ${sql([request(ids.f, TITLE, "open", 50, ids.o)])}`;
    await sql`INSERT INTO requests ${sql([
      request(ids.g, TITLE, "done", 40, ids.f),
      request(ids.f2, "Search hides archived Projects", "open", 10, ids.o2),
    ])}`;
    const numbers = await sql<{ id: string; request_number: number }[]>`
      SELECT id, request_number FROM requests WHERE id IN ${sql(Object.values(ids))}`;
    const code = (id: string) => `LAN-${numbers.find((item) => item.id === id)!.request_number}`;
    return Object.fromEntries(
      Object.entries(ids).map(([name, id]) => [name, { id, code: code(id) }]),
    ) as unknown as Seeded;
  } finally {
    await sql.end();
  }
}

test("follow-ups show under their Original Request, one Request in every copy (#564)", async ({ page }, info) => {
  test.setTimeout(400_000);
  let owner: TestUser | undefined;
  try {
    owner = await createTestUser("follow-up-nesting");
    await page.setViewportSize({ width: 1440, height: 900 });
    const orgId = await provisionAndSignIn(page, owner, { name: "Nesting Owner", workspaceName: "Follow-up nesting" });
    const { o, f, g, o2, f2 } = await seed(orgId, owner.id);
    await page.goto("/");
    await streamedIn(page);
    await expect(row(page, `r:${f.id}`)).toBeVisible();

    await test.step("each copy has its own row and level; only the copy in its own group carries the text button", async () => {
      const levels = {
        [`r:${f2.id}`]: "2",
        [`r:${f.id}`]: "2",
        [`r:${f.id}/${g.id}`]: "3",
        [`r:${o.id}`]: "2",
        [`r:${o.id}/${f.id}`]: "3",
        [`r:${o.id}/${f.id}/${g.id}`]: "4",
      };
      for (const [key, level] of Object.entries(levels))
        await expect(row(page, key)).toHaveAttribute("aria-level", level);
      await expect(textButton(page, `r:${f.id}`, "follow-up-of")).toHaveText(`Follow-up of ${o.code}`);
      await expect(textButton(page, `r:${f2.id}`, "follow-up-of")).toHaveText(`Follow-up of ${o2.code}`);
      for (const key of [`r:${o.id}/${f.id}`, `r:${f.id}/${g.id}`, `r:${o.id}`])
        await expect(textButton(page, key, "follow-up-of")).toHaveCount(0);
      await expect(textButton(page, `r:${o.id}`, "follow-ups")).toHaveText("1 follow-up");
      await expect(row(page, `r:${o.id}`)).toHaveAttribute("aria-expanded", "true");
      await expect(row(page, `r:${f2.id}`)).not.toHaveAttribute("aria-expanded", /.*/);
      // Counts are each group's own Requests: the nested copy of F doesn't count in Done.
      await expect(page.locator('[data-grid-row="g:status:open"]')).toHaveAttribute("aria-label", "Open, 2 Requests");
      await expect(page.locator('[data-grid-row="g:status:done"]')).toHaveAttribute("aria-label", "Done, 33 Requests");
      await info.attach("nested", { body: await page.screenshot(), contentType: "image/png" });
    });

    await test.step("a nested row's lines share one left edge (#702), and each group's count sits by its name (#717)", async () => {
      // L8: the ↳ mark sits before both lines (spec #715: the title, then the meta line), so they start at one x.
      for (const key of [`r:${o.id}/${f.id}`, `r:${o.id}/${f.id}/${g.id}`, `r:${f.id}/${g.id}`]) {
        const starts = await row(page, key).evaluate((element) => {
          const meta = element.querySelector<HTMLElement>("[data-row-meta]")!;
          const title = element.querySelector<HTMLElement>("[data-request-title]")!;
          const mark = meta.parentElement!.querySelector(":scope > svg")!;
          return [title, meta, mark].map((line) => Math.round(line.getBoundingClientRect().left));
        });
        expect(starts[2], `${key}: the ↳ mark stands before the lines`).toBeLessThan(starts[0]);
        expect(new Set(starts.slice(0, 2)).size, `${key}: title and meta line start at ${starts.join(", ")}`).toBe(1);
      }
      // #717 (replacing #702's L11): each count is a bare number right beside its group's name, and every header keeps
      // the + cell, Open's with its button and the others empty, so the cells line up down the list.
      const headers = await page.evaluate(() =>
        [...document.querySelectorAll('main [data-grid-row^="g:"]')].map((header) => {
          const [name, count] = [...header.querySelectorAll("button > span")].map((span) =>
            span.getBoundingClientRect(),
          );
          const cell = header.querySelector('[role="gridcell"]:last-child')!.getBoundingClientRect();
          return {
            gap: count.left - name.right,
            text: header.querySelector("button > span:last-child")!.textContent,
            cell: [Math.round(cell.left), Math.round(cell.right)].join("–"),
          };
        }),
      );
      expect(headers.length).toBeGreaterThan(1);
      for (const header of headers) {
        expect(header.text).toMatch(/^\d+$/);
        expect(header.gap, "the count follows its name").toBeGreaterThanOrEqual(0);
        expect(header.gap, "the count follows its name").toBeLessThan(16);
      }
      const cells = headers.map((header) => header.cell);
      expect(new Set(cells).size, `the + cells sit at ${cells.join(", ")}`).toBe(1);
    });

    await test.step("the preview's stepper counts each Request once, and Show more raises the total (#636)", async () => {
      const preview = page.locator("[data-request-peek]");
      const stepper = preview.getByRole("group", { name: /^Request \d+ of \d+ in the list$/ });
      // Drawn: Open's F2, F and F/G; Done's O, O/F, O/F/G and 24 more of its first 25. 31 rows, 28 Requests.
      await expect(preview).toHaveAttribute("data-request-id", f2.id);
      await expect(stepper).toContainText("1 of 28");
      await row(page, `r:${f2.id}`).focus();
      for (const [key, position] of [
        [`r:${f.id}`, 2],
        [`r:${f.id}/${g.id}`, 3],
        [`r:${o.id}`, 4],
        // F again, nested under O: still the second Request.
        [`r:${o.id}/${f.id}`, 2],
      ] as const) {
        await page.keyboard.press("j");
        await expect.poll(() => focusedRow(page)).toBe(key);
        await expect(stepper).toContainText(`${position} of 28`);
      }
      // Show more under Done draws the rest of its Requests, O2 and its nested F2 among them.
      await page.locator('[data-grid-row="m:status:done"]').getByRole("button", { name: "Show more" }).click();
      // Focus goes to the first Request it drew (A212), and the preview with it.
      await expect(stepper).toContainText("29 of 35");
      await page.goto("/");
      await streamedIn(page);
      await expect(row(page, `r:${f.id}`)).toBeVisible();
    });

    await test.step("← folds an original's follow-ups, the fold survives a reload, and → unfolds them", async () => {
      await row(page, `r:${o.id}`).focus();
      await page.keyboard.press("ArrowLeft");
      await expect(row(page, `r:${o.id}`)).toHaveAttribute("aria-expanded", "false");
      await expect(row(page, `r:${o.id}/${f.id}`)).toHaveCount(0);
      await expect(row(page, `r:${o.id}/${f.id}/${g.id}`)).toHaveCount(0);
      // F's own copy in Open still shows.
      await expect(row(page, `r:${f.id}`)).toBeVisible();
      await expect.poll(() => new URL(page.url()).searchParams.getAll("folded-follow-ups")).toEqual([o.id]);
      await page.reload();
      await streamedIn(page);
      await expect(row(page, `r:${o.id}`)).toHaveAttribute("aria-expanded", "false");
      await expect(row(page, `r:${o.id}/${f.id}`)).toHaveCount(0);
      await row(page, `r:${o.id}`).focus();
      await page.keyboard.press("ArrowRight");
      await expect(row(page, `r:${o.id}/${f.id}`)).toBeVisible();
      await expect.poll(() => new URL(page.url()).searchParams.getAll("folded-follow-ups")).toEqual([]);
      // → again steps to the first follow-up; ← on it folds its own follow-ups, under both its copies, then steps out.
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => focusedRow(page)).toBe(`r:${o.id}/${f.id}`);
      await page.keyboard.press("ArrowLeft");
      await expect(row(page, `r:${o.id}/${f.id}/${g.id}`)).toHaveCount(0);
      await expect(row(page, `r:${f.id}/${g.id}`)).toHaveCount(0);
      await expect(row(page, `r:${f.id}`)).toHaveAttribute("aria-expanded", "false");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => focusedRow(page)).toBe(`r:${o.id}`);
      // The fold button unfolds them again.
      await textButton(page, `r:${f.id}`, "follow-ups").click();
      await expect(row(page, `r:${f.id}/${g.id}`)).toBeVisible();
      await expect(row(page, `r:${o.id}/${f.id}/${g.id}`)).toBeVisible();
    });

    await test.step("the text button jumps to the original past its group's first 25, in a folded group, without opening it", async () => {
      await expect(row(page, `r:${o2.id}`)).toHaveCount(0);
      await page.getByRole("button", { name: "Collapse Done group", exact: true }).click();
      await expect(row(page, `r:${o.id}`)).toBeHidden();
      await textButton(page, `r:${f2.id}`, "follow-up-of").click();
      await expect.poll(() => focusedRow(page)).toBe(`r:${o2.id}`);
      await expect(row(page, `r:${o2.id}`)).toBeInViewport();
      expect(new URL(page.url()).pathname).toBe("/");
      // Without opening it: the preview follows focus to the original (#636).
      await expect(page.locator("[data-request-peek]")).toHaveAttribute("data-request-id", o2.id);
      await expect(page.locator('[data-grid-row="g:status:done"]')).toHaveAttribute("aria-expanded", "true");
    });

    await test.step("Go to LAN-n in the row menu (Shift+F10) does the same jump, on the rows with the text button", async () => {
      const menu = page.getByRole("menu").first();
      const goTo = `Go to ${o.code}`;
      // The nested copy of F has no text button, so no item.
      await row(page, `r:${o.id}/${f.id}`).focus();
      await page.keyboard.press("Shift+F10");
      await expect(menu.getByRole("menuitem", { name: "Copy", exact: true })).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: /^Go to / })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Collapse Done group", exact: true }).click();
      await expect(row(page, `r:${o.id}`)).toBeHidden();
      await row(page, `r:${f.id}`).focus();
      await page.keyboard.press("Shift+F10");
      await expect(menu.getByRole("menuitem", { name: goTo, exact: true })).toBeVisible();
      for (let step = 0; step < 8; step++) {
        if ((await page.evaluate(() => document.activeElement?.textContent?.trim())) === goTo) break;
        await page.keyboard.press("ArrowDown");
      }
      await page.keyboard.press("Enter");
      await expect(menu).toHaveCount(0);
      await expect.poll(() => focusedRow(page)).toBe(`r:${o.id}`);
      await expect(row(page, `r:${o.id}`)).toBeInViewport();
      expect(new URL(page.url()).pathname).toBe("/");
      await expect(page.locator("[data-request-peek]")).toHaveAttribute("data-request-id", o.id);
      // Back to the top for the next steps.
      await row(page, `r:${f.id}`).scrollIntoViewIfNeeded();
    });

    await test.step("checking one copy checks both, and the tray counts the Request once", async () => {
      await row(page, `r:${f.id}`).getByRole("checkbox").check();
      await expect(row(page, `r:${f.id}`)).toHaveAttribute("aria-selected", "true");
      await expect(row(page, `r:${o.id}/${f.id}`)).toHaveAttribute("aria-selected", "true");
      await expect(page.getByText("1 selected", { exact: true })).toBeVisible();
      await row(page, `r:${o.id}/${f.id}`).getByRole("checkbox").uncheck();
      await expect(row(page, `r:${f.id}`)).toHaveAttribute("aria-selected", "false");
      await expect(page.getByText(/\d+ selected/)).toHaveCount(0);
    });

    await test.step("the preview keeps its Request between copies, and Esc leaves it and focus where they are", async () => {
      const preview = page.getByRole("region", { name: "Request preview" });
      const nested = `r:${o.id}/${f.id}/${g.id}`;
      await row(page, nested).locator("[data-request-code]").click();
      await expect(preview).toHaveAttribute("data-request-id", g.id);
      await expect(preview.getByRole("heading", { level: 2, name: TITLE, exact: true })).toBeVisible();
      await expect(row(page, nested)).toHaveAttribute("aria-controls", /.+/);
      // The other copy of G: the preview stays on G, and focus moves there.
      await row(page, `r:${f.id}/${g.id}`).locator("[data-request-code]").click();
      await expect.poll(() => focusedRow(page)).toBe(`r:${f.id}/${g.id}`);
      await expect(page.locator(`[data-request-peek][data-request-id="${g.id}"]`)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(preview).toHaveAttribute("data-request-id", g.id);
      await expect.poll(() => focusedRow(page)).toBe(`r:${f.id}/${g.id}`);
    });

    await test.step("a follow-up's page lists its line of work only in the side panel's tree (#720)", async () => {
      await page.goto(`/requests/${f.id}`);
      const main = page.getByRole("main");
      const panel = main.getByRole("complementary", { name: "Details", exact: true });
      const tree = panel.getByRole("group", { name: "Follow-ups" });
      // The Original Request, This Request (current, not a link), then its own follow-up.
      await expect(tree.getByRole("listitem")).toHaveText([
        new RegExp(`^${TITLE}${o.code}·Done·`),
        `${f.code} This Request`,
        new RegExp(`^${TITLE}${g.code}·Done·`),
      ]);
      await expect(tree.getByRole("link")).toHaveCount(2);
      await expect(tree.locator('[aria-current="page"]')).toHaveText(`${f.code} This Request`);
      await expect(panel.getByRole("region", { name: "Their other Requests" })).not.toContainText(
        new RegExp(`${o.code}\\b|${g.code}\\b`),
      );
      // The column names the Original Request in its meta line, and its Activity lists no follow-ups (#720, #721).
      const activity = main.getByRole("region", { name: "Activity", exact: true });
      await expect(activity.getByText("requested this")).toBeVisible({ timeout: 30_000 });
      await expect(activity).not.toContainText("Follow-ups");
      await page.screenshot({ path: info.outputPath("follow-up-tree-1440.png") });
    });
  } finally {
    if (owner) {
      await cleanupTestWorkspace(owner.id);
      await deleteTestUser(owner.id);
    }
  }
});
