import { expect, test, type Page } from "./helpers/test";

import { createRoleWorkspace, hydrated, type Person } from "./helpers/role-workspace";

// #624 (spec #620, copy from #616): Settings → Notifications, for each of the four roles. Each change saves as it is
// made and is still there after a reload; turning notifications back on returns to email with All activity as it
// was. At phone width each switch stays at its row's right. Send to needs Slack connected, which stays switched off
// here; its saves are covered by notification-actions.test.ts and slack-actions.test.ts.

// Read inside the main landmark: while the page streams in, React keeps the finished page in a hidden `div#S:<n>` at the
// end of the body for a moment before it swaps it in, so a page-wide `#settings-notifications` briefly finds two.
const section = (page: Page) => page.getByRole("main").locator("#settings-notifications");
const allow = (page: Page) => section(page).getByRole("switch", { name: "Allow notifications" });
const allActivity = (page: Page) => section(page).getByRole("switch", { name: "All activity" });
const shot = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

const OFF = "Lane sends you nothing about Requests, not even when a result is due.";
const ALL_ON = "Also every comment and change on Requests you’re subscribed to.";
const THINGS_FOR_YOU = "Only things for you, like reviews, Concerns, results due and mentions.";
const MENTIONS_ONLY = "Only comments that mention you.";

async function open(page: Page) {
  await page.goto("/settings/profile?section=notifications");
  // The loading frame's placeholder section has no id, so this is the page itself.
  await expect(section(page)).toHaveCount(1, { timeout: 30_000 });
  await expect(section(page).getByRole("heading", { name: "Notifications" })).toBeVisible({ timeout: 30_000 });
  await hydrated(allow(page));
}

/** Flips a switch and waits for its save to answer. */
async function flip(page: Page, name: "Allow notifications" | "All activity") {
  const control = section(page).getByRole("switch", { name });
  const before = await control.getAttribute("aria-checked");
  const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.ok());
  await control.click();
  await expect(control).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
  await saved;
}

async function walk(person: Person, role: string) {
  const { page } = person;
  await open(page);
  const startsAllActivity = role === "guest";
  await expect(allow(page)).toHaveAttribute("aria-checked", "true");
  await expect(allActivity(page)).toHaveAttribute("aria-checked", String(startsAllActivity));
  await expect(section(page)).toContainText(`By email to ${person.email}, a few minutes after something happens.`);
  await expect(section(page)).toContainText("Email or Slack messages Lane sends you about Requests in this workspace.");
  await expect(section(page)).toContainText(
    "Your Inbox always shows everything. Sign-in codes and invitations always send.",
  );
  if (!startsAllActivity) await expect(section(page)).toContainText(role === "viewer" ? MENTIONS_ONLY : THINGS_FOR_YOU);
  await expect(section(page)).not.toContainText("Needs you and mentions");
  await shot(page, `${role}-defaults`);

  if (!startsAllActivity) await flip(page, "All activity");
  await expect(section(page)).toContainText(ALL_ON);
  await flip(page, "Allow notifications");
  await expect(section(page)).toContainText(OFF);
  await expect(allActivity(page)).toHaveCount(0);

  await page.reload();
  await open(page);
  await expect(allow(page)).toHaveAttribute("aria-checked", "false");
  await expect(section(page)).toContainText(OFF);
  await shot(page, `${role}-off`);

  await flip(page, "Allow notifications");
  await page.reload();
  await open(page);
  await expect(allow(page)).toHaveAttribute("aria-checked", "true");
  await expect(allActivity(page)).toHaveAttribute("aria-checked", "true");
  await expect(section(page)).toContainText(`By email to ${person.email}`);

  await flip(page, "All activity");
  await page.reload();
  await open(page);
  await expect(allActivity(page)).toHaveAttribute("aria-checked", "false");
  await expect(section(page)).toContainText(role === "viewer" || role === "guest" ? MENTIONS_ONLY : THINGS_FOR_YOU);
}

test("Settings → Notifications: each role changes each switch, and it is kept after a reload", async ({ browser }) => {
  test.setTimeout(600_000);
  const workspace = await createRoleWorkspace(browser, "Notification settings");
  try {
    for (const role of ["admin", "member", "viewer", "guest"] as const)
      await test.step(`a ${role}`, () => walk(workspace.people[role], role));

    await test.step("at phone width the switches stay at their rows' right", async () => {
      const { page } = workspace.people.member;
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await open(page);
        for (const name of ["Allow notifications", "All activity"] as const) {
          const control = section(page).getByRole("switch", { name });
          const row = control.locator("xpath=ancestor::div[contains(@class,'groupRow')][1]");
          const text = row.locator("strong").first().locator("xpath=..");
          const [rowBox, textBox, switchBox] = await Promise.all([
            row.boundingBox(),
            text.boundingBox(),
            control.boundingBox(),
          ]);
          // Beside the label and hint, at the row's right: a stacked control would sit under them, at the left.
          expect(switchBox!.x).toBeGreaterThanOrEqual(textBox!.x + textBox!.width);
          expect(switchBox!.y).toBeLessThan(textBox!.y + textBox!.height);
          expect(rowBox!.x + rowBox!.width - (switchBox!.x + switchBox!.width)).toBeLessThan(32);
        }
        await shot(page, `phone-${width}`);
      }
    });
  } finally {
    await workspace.close();
  }
});
