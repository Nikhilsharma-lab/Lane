// PROTOTYPE (#687), throwaway: Edit and Delete open their dialogs from each direction's menu or button (LAN-22, Priya).
import { chromium } from "@playwright/test";
const REQUESTS = JSON.parse(process.env.REQUESTS);
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto("http://localhost:3687/login");
await page.getByLabel(/email/i).fill("priya.raman@copperline.example");
await page
  .getByLabel(/password/i)
  .first()
  .fill("copperline-local-proto-687");
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /^sign in$/i }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));
const open = async (v, how) => {
  await page.goto(`http://localhost:3687/requests/${REQUESTS["LAN-22"]}?v=${v}`);
  await page.locator("[data-slot=page-strip]").first().waitFor();
  await page.waitForTimeout(800);
  await how();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ timeout: 5000 });
  const name = (await dialog.locator("h2").first().textContent())?.trim();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  const focus = await page.evaluate(
    () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
  );
  console.log(`v${v}: ${name} · focus after Escape: ${focus}`);
};
const menu = (label, item) => async () => {
  await page.getByRole("button", { name: label }).first().click();
  await page.getByRole("menuitem", { name: item }).click();
};
await open(2, menu("More actions", "Edit Request"));
await open(2, menu("More actions", "Delete Request"));
await open(3, () => page.getByRole("button", { name: "Edit Request" }).first().click());
await open(3, menu("More actions", "Delete Request"));
await open(4, () => page.getByRole("button", { name: "Edit", exact: true }).click());
await open(4, menu("More Request actions", "Delete Request"));
await browser.close();
