import { expect, test, type Page } from "./helpers/test";

import { signUnsubscribeToken } from "../src/lib/unsubscribe-token";
import { provisionTestWorkspace } from "./helpers/cleanup";
import { hydrated } from "./helpers/role-workspace";
import { e2eAuthSecret } from "./helpers/safety";
import { createTestUser, deleteTestUser, signInTestUser } from "./helpers/test-user";

// #625 (spec #620, "Unsubscribing"): an email's turn-off link, opened signed out. Opening it asks first; confirming
// turns off notifications from that workspace only, which Settings → Notifications shows once the person signs in.
// The mail app's one-click POST does the same for its workspace, with no page and no session.

const link = (orgId: string, userId: string) =>
  `/unsubscribe?token=${signUnsubscribeToken({ orgId, userId }, e2eAuthSecret())}`;
const allow = (page: Page) =>
  page.locator("#settings-notifications").getByRole("switch", { name: "Allow notifications" });

async function notificationsIn(page: Page, email: string, orgId: string) {
  await signInTestUser(page, { email }, orgId);
  await page.goto("/settings/profile?section=notifications");
  await hydrated(allow(page));
  return allow(page);
}

test("an email's turn-off link: confirm signed out, then Settings shows that workspace off", async ({
  browser,
  playwright,
}) => {
  test.setTimeout(300_000);
  const person = await createTestUser("unsubscribe");
  const name = "Una Subscriber";
  const acme = await provisionTestWorkspace({ userId: person.id, email: person.email, name, workspaceName: "Acme" });
  const other = await provisionTestWorkspace({ userId: person.id, email: person.email, name, workspaceName: "Other" });
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await test.step("opened signed out, the page asks first and changes nothing", async () => {
      await page.goto(link(acme, person.id));
      await expect(page).toHaveURL(/\/unsubscribe\?token=/);
      await expect(page.getByRole("heading", { name: "Turn off notifications from Acme?" })).toBeVisible();
      await expect(page.getByText(`Lane will stop emailing ${person.email} about Requests in Acme.`)).toBeVisible();
      await expect(page.getByRole("link", { name: "Choose what to get instead" })).toHaveAttribute(
        "href",
        "/settings/profile?section=notifications",
      );
      await page.screenshot({ path: test.info().outputPath("confirm.png"), fullPage: true });
    });

    await test.step("confirming shows the done state", async () => {
      const button = page.getByRole("button", { name: "Turn off notifications" });
      await hydrated(button);
      await button.click();
      await expect(page.getByRole("heading", { name: "Notifications from Acme are off" })).toBeVisible();
      await expect(page.getByText(`Lane has stopped emailing ${person.email} about Requests in Acme.`)).toBeVisible();
      await expect(page.getByRole("link", { name: "Change this in Settings" })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("done.png"), fullPage: true });
    });

    await test.step("signed in, Allow notifications is off for Acme and still on for Other", async () => {
      await expect(await notificationsIn(page, person.email, acme)).toHaveAttribute("aria-checked", "false");
      await expect(await notificationsIn(page, person.email, other)).toHaveAttribute("aria-checked", "true");
    });

    await test.step("the mail app's one-click POST turns off Other, with no session", async () => {
      const mailApp = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
      const answer = await mailApp.post(link(other, person.id).replace("/unsubscribe", "/api/unsubscribe"), {
        form: { "List-Unsubscribe": "One-Click" },
      });
      expect(answer.status()).toBe(200);
      await mailApp.dispose();
      await expect(await notificationsIn(page, person.email, other)).toHaveAttribute("aria-checked", "false");
    });
  } finally {
    await context.close();
    await deleteTestUser(person.id);
  }
});
