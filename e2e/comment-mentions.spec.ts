import { createRoleWorkspace, hydrated, seedRoleRequest } from "./helpers/role-workspace";
import { withE2EDatabase } from "./helpers/database";
import { expect, test } from "./helpers/test";
import { button, commentBox, openRequest } from "./workspace-roles-fixtures";
import type { Page } from "@playwright/test";

// #623: @mentions in comments, in all four roles. The picker offers exactly the people who can see the Request and
// works by keyboard; the people mentioned see "mentioned you" in their Inbox; a mention shows the current name.
const picker = (page: Page) => page.getByRole("listbox", { name: "People" });
const options = (page: Page) => picker(page).getByRole("option");
/** The picker offers exactly these people, in this order. Each option also holds the avatar's hidden initials. */
const offers = (page: Page, names: string[]) =>
  expect(options(page)).toHaveText(names.map((name) => new RegExp(`${name}$`)));
const mention = (page: Page, name: string) =>
  page.locator('[class*="mention"]').filter({ hasText: new RegExp(`^@${name}$`) });
const mentionedRow = (page: Page, actor: string, title: string) =>
  page
    .getByRole("region", { name: "For your information" })
    .locator("[data-inbox-item]")
    .filter({ hasText: `${actor} mentioned you` })
    .filter({ hasText: title });

test("a Member mentions a Viewer and the Guest by keyboard, and each sees “mentioned you” in their Inbox", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const team = await createRoleWorkspace(browser, "Mention Harbour");
  try {
    const { admin, member, guest, viewer } = team.people;
    const guestsOwn = await seedRoleRequest(team.orgId, guest, "Gita's submission", { guestSubmission: true });
    const adminsOwn = await seedRoleRequest(team.orgId, admin, "Ada's request", { prd: true });
    const page = member.page;

    // On someone else's Request, the Guest isn't offered.
    await openRequest(page, adminsOwn, "Ada's request");
    await hydrated(commentBox(page));
    await commentBox(page).click();
    await commentBox(page).pressSequentially("@");
    await offers(page, ["Ada Admin", "Mina Member", "Vera Viewer"]);
    await page.keyboard.press("Escape");
    await expect(picker(page)).toHaveCount(0);
    await expect(commentBox(page)).toBeFocused();

    // On the Guest's own submission, they are, and typing narrows the list.
    await openRequest(page, guestsOwn, "Gita's submission");
    const box = commentBox(page);
    await hydrated(box);
    await box.click();
    await box.pressSequentially("@");
    await offers(page, ["Ada Admin", "Gita Guest", "Mina Member", "Vera Viewer"]);
    await expect(box).toHaveAttribute("aria-expanded", "true");
    await box.pressSequentially("v");
    await offers(page, ["Vera Viewer"]);
    await page.keyboard.press("Enter");
    await expect(box).toHaveValue("@Vera Viewer ");
    await box.pressSequentially("and @g");
    await offers(page, ["Gita Guest"]);
    await page.keyboard.press("ArrowDown");
    await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Tab");
    await box.pressSequentially("can you check the copy?");
    await expect(box).toHaveValue("@Vera Viewer and @Gita Guest can you check the copy?");
    await button(page, "Post comment").click();
    await expect(page.getByRole("status").filter({ hasText: "Comment posted." })).toBeAttached();
    await page.reload();
    await expect(mention(page, "Vera Viewer")).toBeVisible();
    await expect(mention(page, "Gita Guest")).toBeVisible();

    for (const person of [viewer, guest]) {
      await person.page.goto("/inbox");
      await expect(mentionedRow(person.page, "Mina Member", "Gita's submission")).toBeVisible({ timeout: 30_000 });
    }

    // A mention shows the person's current name.
    await withE2EDatabase((sql) => sql`update profiles set full_name = 'Vera Moreno' where id = ${viewer.id}`);
    await openRequest(admin.page, guestsOwn, "Gita's submission");
    await expect(mention(admin.page, "Vera Moreno")).toBeVisible();
    await expect(admin.page.getByText("<@", { exact: false })).toHaveCount(0);
  } finally {
    await team.close();
  }
});
