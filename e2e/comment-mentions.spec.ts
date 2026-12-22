import { createRoleWorkspace, hydrated, seedRoleRequest } from "./helpers/role-workspace";
import { withE2EDatabase } from "./helpers/database";
import { expect, test } from "./helpers/test";
import { button, commentBox, main, openRequest } from "./workspace-roles-fixtures";
import type { Page } from "@playwright/test";

// #623: @mentions in comments, in Lane's three roles. The picker offers exactly the people who can see the Request and
// works by keyboard; the people mentioned see "mentioned you" in their Inbox; a mention shows the current name, or
// @someone for a person nobody can name. A Viewer subscribes on a Request (#621) and hears its next comment.
const picker = (page: Page) => page.getByRole("listbox", { name: "People" });
const options = (page: Page) => picker(page).getByRole("option");
/** The picker offers exactly these people, in this order. Each option also holds the avatar's hidden initials. */
const offers = (page: Page, names: string[]) =>
  expect(options(page)).toHaveText(names.map((name) => new RegExp(`${name}$`)));
/** In the page on screen: while it streams in, React can still hold a hidden copy of the thread. */
const mention = (page: Page, name: string) =>
  main(page)
    .locator('[class*="mention"]')
    .filter({ hasText: new RegExp(`^@${name}$`) });
const mentionedRow = (page: Page, actor: string, title: string) =>
  page
    .getByRole("region", { name: "For your information" })
    .locator("[data-inbox-item]")
    .filter({ hasText: `${actor} mentioned you` })
    .filter({ hasText: title });

test("a Member mentions a Viewer and an Admin by keyboard, and each sees “mentioned you” in their Inbox", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Mention Harbour");
  try {
    const { admin, member, viewer } = team.people;
    const membersOwn = await seedRoleRequest(team.orgId, member, "Mina's request", { prd: true });
    const adminsOwn = await seedRoleRequest(team.orgId, admin, "Ada's request", { prd: true });
    const page = member.page;

    // Everyone in the workspace can see the Request, so the picker offers everyone; Escape closes it.
    await openRequest(page, adminsOwn, "Ada's request");
    await hydrated(commentBox(page));
    await commentBox(page).click();
    await commentBox(page).pressSequentially("@");
    await offers(page, ["Ada Admin", "Mina Member", "Vera Viewer"]);
    await page.keyboard.press("Escape");
    await expect(picker(page)).toHaveCount(0);
    await expect(commentBox(page)).toBeFocused();

    // Typing narrows the list. These mentions are on the Member's own Request: a mention subscribes the Viewer
    // (#661), and the Viewer subscribes to the Admin's Request by hand below.
    await openRequest(page, membersOwn, "Mina's request");
    const box = commentBox(page);
    await hydrated(box);
    await box.click();
    await box.pressSequentially("@");
    await offers(page, ["Ada Admin", "Mina Member", "Vera Viewer"]);
    await expect(box).toHaveAttribute("aria-expanded", "true");
    await box.pressSequentially("v");
    await offers(page, ["Vera Viewer"]);
    await page.keyboard.press("Enter");
    await expect(box).toHaveValue("@Vera Viewer ");
    await box.pressSequentially("and @a");
    await offers(page, ["Ada Admin"]);
    await page.keyboard.press("ArrowDown");
    await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Tab");
    await box.pressSequentially("can you check the copy?");
    await expect(box).toHaveValue("@Vera Viewer and @Ada Admin can you check the copy?");
    await button(page, "Post comment").click();
    await expect(page.getByRole("status").filter({ hasText: "Comment posted." })).toBeAttached();
    await page.reload();
    await expect(mention(page, "Vera Viewer")).toBeVisible();
    await expect(mention(page, "Ada Admin")).toBeVisible();

    for (const person of [viewer, admin]) {
      await person.page.goto("/inbox");
      await expect(mentionedRow(person.page, "Mina Member", "Mina's request")).toBeVisible({ timeout: 30_000 });
    }

    // A mention shows the person's current name.
    await withE2EDatabase((sql) => sql`update profiles set full_name = 'Vera Moreno' where id = ${viewer.id}`);
    await openRequest(admin.page, membersOwn, "Mina's request");
    await expect(mention(admin.page, "Vera Moreno")).toBeVisible();
    await expect(admin.page.getByText("<@", { exact: false })).toHaveCount(0);

    // A mention of someone nobody can name any more (they left) reads as @someone, never as its token.
    await withE2EDatabase(
      (sql) =>
        sql`insert into comments (request_id, author_id, body) values (${adminsOwn}, ${admin.id}, ${"<@user_who_left> had a view on this"})`,
    );
    await openRequest(admin.page, adminsOwn, "Ada's request");
    await expect(main(admin.page).getByText("@someone had a view on this")).toBeVisible();
    await expect(admin.page.getByText("<@", { exact: false })).toHaveCount(0);

    // #621: a Viewer, never subscribed without asking, subscribes on the Request's page; it holds after a reload,
    // and the next comment reaches their Inbox.
    await openRequest(viewer.page, adminsOwn, "Ada's request");
    const subscribe = button(viewer.page, "Subscribe");
    await hydrated(subscribe);
    // The button changes at once; the reload waits for the save's answer, or it would cut the save off.
    // The page calls other actions too: this is the Subscribe save, setRequestSubscription(id, true, context).
    const saved = viewer.page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        (response.request().postData() ?? "").startsWith(`["${adminsOwn}",true,`),
    );
    await subscribe.click();
    await expect(button(viewer.page, "Unsubscribe")).toBeVisible();
    expect((await saved).ok()).toBe(true);
    await viewer.page.reload();
    await expect(button(viewer.page, "Unsubscribe")).toBeVisible();
    await openRequest(page, adminsOwn, "Ada's request");
    await hydrated(commentBox(page));
    await commentBox(page).fill("Shipping the new copy on Friday.");
    await button(page, "Post comment").click();
    await expect(page.getByRole("status").filter({ hasText: "Comment posted." })).toBeAttached();
    await viewer.page.goto("/inbox");
    await expect(
      viewer.page
        .getByRole("region", { name: "For your information" })
        .locator("[data-inbox-item]")
        .filter({ hasText: "Mina Member commented" })
        .filter({ hasText: "Ada's request" }),
    ).toBeVisible({ timeout: 30_000 });
  } finally {
    await team.close();
  }
});

// The people load once, when the comment box is first focused. On a freshly started server that first load once failed
// while @ was typed, and the picker offered nobody until the next keystroke. Now it says people are loading and tries
// again by itself. Here the first answer that carries the people is held until @ is typed, then lost.
test("the picker says people are loading, and tries again by itself when their first load fails", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const team = await createRoleWorkspace(browser, "Mention Retry");
  try {
    const { admin, member } = team.people;
    const adminsOwn = await seedRoleRequest(team.orgId, admin, "Ada's request");
    const page = member.page;
    const loading = page.getByRole("status").filter({ hasText: "Loading people…" });
    let lost = 0;
    let typed!: () => void;
    const atSign = new Promise<void>((resolve) => (typed = resolve));
    await page.route(`**/requests/${adminsOwn}*`, async (route) => {
      const request = route.request();
      if (lost > 0 || request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
      const response = await route.fetch();
      const body = await response.text();
      if (!body.includes('"people":[')) return route.fulfill({ response, body });
      lost += 1;
      await atSign;
      return route.abort("failed");
    });

    await openRequest(page, adminsOwn, "Ada's request");
    const box = commentBox(page);
    await hydrated(box);
    await box.click();
    await box.pressSequentially("@");
    // Soft, so a picker that shows nothing while loading also shows whether it tries again.
    await expect.soft(loading).toBeVisible();
    await expect(picker(page)).toHaveCount(0);
    typed();
    await offers(page, ["Ada Admin", "Mina Member", "Vera Viewer"]);
    expect(lost).toBe(1);
    await expect(loading).toHaveCount(0);
  } finally {
    await team.close();
  }
});
