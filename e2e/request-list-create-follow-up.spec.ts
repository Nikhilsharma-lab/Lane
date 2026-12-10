import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { cleanupTestWorkspace, e2eDatabase } from "./helpers/cleanup";
import { createTestUser, deleteTestUser, type TestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { streamedIn } from "./helpers/streamed";
import { journeyPopup } from "./helpers/journey";
import { createRoleWorkspace } from "./helpers/role-workspace";
import { withE2EDatabase } from "./helpers/database";

/**
 * #565: "Create follow-up Request" in a released Request's row menu opens the Journey's follow-up popup over the list.
 * Created there, the person stays on the list: the new follow-up's copy nested under the row they right-clicked takes
 * focus (its follow-ups unfold first), with the new-row fade-in and a toast offering Open Request. When filters hide
 * it, the toast offers Show it, which widens only those filters. Cancel, Escape and × return focus to the row.
 *
 * Seeded straight into the workspace, grouped by Status:
 *   Open:      F0 (an earlier follow-up of O)
 *   Done:      D, not released
 *   Measuring: O, released, with F0 nested under it
 */

const TITLE = "Checkout drops at the payment step";
const FOLLOW_UP = "Create follow-up Request";
const row = (page: Page, key: string) => page.locator(`[role="row"][data-grid-row="${key}"]`);
const menu = (page: Page) => page.getByRole("menu").first();
const toasts = (page: Page) => page.locator("section[aria-live][aria-relevant]");
const focusedRow = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest<HTMLElement>("[data-grid-row]")?.dataset.gridRow ?? null);
/** Whether the focused row shows the keyboard ring: what tells a person where focus is, after a click too. */
const focusRingShows = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    return Boolean(active?.matches(":focus-visible") && getComputedStyle(active).outlineStyle !== "none");
  });

/** Records each grid row the page animates from here on (the new-row fade-in runs through Element.animate). */
const recordAnimatedRows = (page: Page) =>
  page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { animatedRows: string[] }).animatedRows = seen;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element["animate"]>) {
      const key = (this as HTMLElement).dataset?.gridRow;
      if (key && (args[0] as Keyframe[] | null)?.[0]?.opacity === 0) seen.push(key);
      return animate.apply(this, args);
    };
  });
const animatedRows = (page: Page) =>
  page.evaluate(() => (window as unknown as { animatedRows: string[] }).animatedRows);

/** The menu's entries in order: each item by its name, and each separator. */
const menuEntries = (page: Page) =>
  menu(page).evaluate((element) =>
    [...element.querySelectorAll(':scope > [role="separator"], :scope > [role^="menuitem"]')].map((item) =>
      item.getAttribute("role") === "separator" ? "—" : (item.textContent ?? "").trim(),
    ),
  );

/** A release recorded by `ownerId`, the Requester, as the database keeps it: the release and the event that saved it. */
function release(ownerId: string) {
  const fact = {
    exposureDate: "2026-12-01",
    audience: "All shoppers",
    evidence: "Rollout log",
    dueDate: "2027-12-01",
    startDate: "2026-12-01",
    windowKind: "relative",
  };
  const event = {
    operationId: randomUUID(),
    fingerprint: "0".repeat(64),
    actorId: ownerId,
    at: new Date().toISOString(),
    input: { kind: "release" },
    previousRelease: null,
    release: fact,
    previousOwnerId: ownerId,
    ownerId,
    revision: 1,
  };
  return { version: 1, ownerId, release: fact, history: [event] };
}

type Seeded = Record<"o" | "f0" | "d", { id: string; code: string }>;

async function seed(orgId: string, userId: string): Promise<Seeded> {
  const sql = e2eDatabase();
  const ids = { o: randomUUID(), f0: randomUUID(), d: randomUUID() };
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const base = { org_id: orgId, description: "Seeded by request-list-create-follow-up.spec.ts", created_by: userId };
  try {
    await sql`INSERT INTO requests ${sql([
      { ...base, id: ids.o, title: TITLE, status: "done", assigned_to: userId, created_at: minutesAgo(100) },
      {
        ...base,
        id: ids.d,
        title: "Search hides archived Projects",
        status: "done",
        assigned_to: userId,
        created_at: minutesAgo(90),
      },
    ])}`;
    await sql`UPDATE requests SET release_state = ${sql.json(release(userId))} WHERE id = ${ids.o}`;
    await sql`INSERT INTO requests ${sql({ ...base, id: ids.f0, title: TITLE, status: "open", created_at: minutesAgo(50), follow_up_of: ids.o })}`;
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

/**
 * Release history is immutable, so a released Request outlives its workspace's delete. On this local database the
 * spec's own Requests go first, past that guard, and then the workspace goes as usual.
 */
// Turning the guard off is for a local lane_test_* database only, never Lane Staging (assertE2ETarget allows both).
test.skip(
  process.env.LANE_E2E_LOCAL_DATABASE !== "1",
  "deletes released Requests past their guard: a local lane_test_* database only",
);
const dropRequests = (orgId: string) =>
  withE2EDatabase((sql) =>
    sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`DELETE FROM requests WHERE org_id = ${orgId}`;
    }),
  );

/** The follow-ups of `originalId` saved since `known`. */
const newFollowUps = (originalId: string, known: string[]) =>
  withE2EDatabase(async (sql) => {
    const rows = await sql<{ id: string }[]>`SELECT id FROM requests WHERE follow_up_of = ${originalId}`;
    return rows.map((item) => item.id).filter((id) => !known.includes(id));
  });

async function openFollowUpFromMenu(page: Page, key: string) {
  await row(page, key).click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: FOLLOW_UP, exact: true }).click();
  return journeyPopup(page, FOLLOW_UP);
}

test("a follow-up created from a row's menu stays on the list, focused under its original (#565)", async ({
  page,
}, info) => {
  test.setTimeout(400_000);
  let owner: TestUser | undefined;
  let orgId: string | undefined;
  try {
    owner = await createTestUser("list-follow-up");
    await page.setViewportSize({ width: 1440, height: 900 });
    orgId = await provisionAndSignIn(page, owner, { name: "Follow Owner", workspaceName: "List follow-ups" });
    const { o, f0, d } = await seed(orgId, owner.id);
    await page.goto("/");
    await streamedIn(page);
    await expect(row(page, `r:${o.id}`)).toBeVisible();

    await test.step("a released row's menu has the item in its own section before Copy; an unreleased one doesn't", async () => {
      await row(page, `r:${o.id}`).click({ button: "right" });
      await expect(menu(page)).toBeVisible();
      // Measuring has no lifecycle verb and no Priority (it changes only while Open).
      expect((await menuEntries(page)).slice(0, 5)).toEqual(["Status", "—", FOLLOW_UP, "—", "Copy"]);
      await page.keyboard.press("Escape");
      await row(page, `r:${d.id}`).click({ button: "right" });
      await expect(menu(page).getByRole("menuitem", { name: "Copy", exact: true })).toBeVisible();
      await expect(menu(page).getByRole("menuitem", { name: FOLLOW_UP })).toHaveCount(0);
      await page.keyboard.press("Escape");
    });

    await test.step("the Menu key and Shift+F10 reach it; Escape, Cancel and × give focus back to the row", async () => {
      for (const [key, close] of [
        ["Shift+F10", "Escape"],
        ["ContextMenu", "Cancel"],
      ] as const) {
        await row(page, `r:${o.id}`).focus();
        await page.keyboard.press(key);
        await expect(menu(page)).toBeVisible();
        for (let step = 0; step < 6; step++) {
          const name = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
          if (name === FOLLOW_UP) break;
          await page.keyboard.press("ArrowDown");
        }
        await page.keyboard.press("Enter");
        const popup = journeyPopup(page, FOLLOW_UP);
        await expect(popup).toBeVisible();
        await expect(popup.getByText(`Follow-up of ${o.code} · ${TITLE}`, { exact: true })).toBeVisible();
        await expect(popup.getByLabel("What changed and why")).toBeFocused();
        if (close === "Escape") await page.keyboard.press("Escape");
        else await popup.getByRole("button", { name: "Cancel", exact: true }).click();
        await expect(popup).toHaveCount(0);
        await expect.poll(() => focusedRow(page)).toBe(`r:${o.id}`);
      }
      const popup = await openFollowUpFromMenu(page, `r:${o.id}`);
      await popup.getByRole("button", { name: "Close dialog" }).click();
      await expect(popup).toHaveCount(0);
      await expect.poll(() => focusedRow(page)).toBe(`r:${o.id}`);
    });

    await test.step("creating stays on the list and focuses the new copy under the original, unfolded first", async () => {
      // Folded away: the new follow-up unfolds them before it takes focus.
      await row(page, `r:${o.id}`).locator('[data-row-property="follow-ups"]').click();
      await expect(row(page, `r:${o.id}`)).toHaveAttribute("aria-expanded", "false");
      await recordAnimatedRows(page);
      const popup = await openFollowUpFromMenu(page, `r:${o.id}`);
      await popup.getByLabel("What changed and why").fill("Returning shoppers still drop at the card step.");
      await popup.getByRole("button", { name: FOLLOW_UP, exact: true }).click();
      await expect(popup).toHaveCount(0);
      await expect.poll(() => newFollowUps(o.id, [f0.id]), { timeout: 20_000 }).toHaveLength(1);
      const [created] = await newFollowUps(o.id, [f0.id]);
      const nested = `r:${o.id}/${created}`;
      await expect.poll(() => focusedRow(page), { timeout: 20_000 }).toBe(nested);
      expect(new URL(page.url()).pathname).toBe("/");
      await expect(row(page, `r:${o.id}`)).toHaveAttribute("aria-expanded", "true");
      await expect(row(page, nested)).toBeInViewport();
      // A pointer made it, and the row still shows where focus is: the keyboard ring, and the new-row fade-in.
      expect(await focusRingShows(page)).toBe(true);
      expect(await animatedRows(page)).toContain(nested);
      const toast = toasts(page);
      await expect(toast.getByText("Follow-up Request created", { exact: true })).toBeVisible();
      await expect(toast.getByText("Open and ready to be picked up.", { exact: true })).toBeVisible();
      await expect(toast.getByRole("button", { name: "Open Request", exact: true })).toBeVisible();
      await info.attach("created", { body: await page.screenshot(), contentType: "image/png" });
    });

    await test.step("with Open filtered out, the toast says so, and Show it widens only that filter", async () => {
      await page.goto("/?status=measuring&title=checkout");
      await streamedIn(page);
      await expect(row(page, `r:${o.id}`)).toBeVisible();
      const known = await newFollowUps(o.id, []);
      await recordAnimatedRows(page);
      const popup = await openFollowUpFromMenu(page, `r:${o.id}`);
      await popup.getByLabel("What changed and why").fill("Card step still loses returning shoppers.");
      await popup.getByRole("button", { name: FOLLOW_UP, exact: true }).click();
      await expect(popup).toHaveCount(0);
      const toast = toasts(page);
      await expect(toast.getByText("It’s hidden by your current filters.", { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(toast.getByText("Follow-up Request created", { exact: true })).toBeVisible();
      const [created] = await newFollowUps(o.id, known);
      await toast.getByRole("button", { name: "Show it", exact: true }).click();
      await expect.poll(() => new URL(page.url()).searchParams.get("status")).toBe("open");
      expect(new URL(page.url()).searchParams.get("title")).toBe("checkout");
      // Open alone hides the original, so the follow-up shows on its own, where focus lands.
      await expect.poll(() => focusedRow(page)).toBe(`r:${created}`);
      expect(await focusRingShows(page)).toBe(true);
      expect(await animatedRows(page)).toContain(`r:${created}`);
    });
  } finally {
    if (orgId) await dropRequests(orgId);
    if (owner) {
      await cleanupTestWorkspace(owner.id);
      await deleteTestUser(owner.id);
    }
  }
});

test("Members see the item; Guests and Viewers never do (#565)", async ({ browser }) => {
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Follow-up roles");
  try {
    const { admin, member, guest, viewer } = team.people;
    const [o, g] = [randomUUID(), randomUUID()];
    await withE2EDatabase(async (sql) => {
      const seeded = (id: string, by: string, title: string) => ({
        id,
        org_id: team.orgId,
        title,
        description: "Seeded by request-list-create-follow-up.spec.ts",
        created_by: by,
        assigned_to: admin.id,
        status: "done",
      });
      await sql`INSERT INTO requests ${sql([
        seeded(o, admin.id, TITLE),
        seeded(g, guest.id, "Guest: receipts miss the VAT line"),
      ])}`;
      await sql`UPDATE requests SET release_state = ${sql.json(release(admin.id))} WHERE id IN ${sql([o, g])}`;
    });
    for (const [person, id, offered] of [
      [member, o, true],
      [viewer, o, false],
      [guest, g, false],
    ] as const) {
      await person.page.goto("/");
      await streamedIn(person.page);
      await row(person.page, `r:${id}`).click({ button: "right" });
      await expect(menu(person.page).getByRole("menuitem", { name: "Copy", exact: true })).toBeVisible();
      await expect(menu(person.page).getByRole("menuitem", { name: FOLLOW_UP, exact: true })).toHaveCount(
        offered ? 1 : 0,
      );
      await person.page.keyboard.press("Escape");
    }
  } finally {
    await dropRequests(team.orgId);
    await team.close();
  }
});
