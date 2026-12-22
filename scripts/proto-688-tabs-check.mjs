// PROTOTYPE (#688), throwaway: the Tabs direction's hidden panels, and the bar's jumps reaching forms from any tab.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
const BASE = "http://localhost:3688";
const OUT = path.join(homedir(), "Documents/Work/lane-build-notes/proto-688/tabs");
execFileSync("mkdir", ["-p", OUT]);
const db = readFileSync(".proto-688-db", "utf8").trim();
const ids = Object.fromEntries(execFileSync("psql", [`postgresql://nikhilsharma@localhost:5432/${db}`, "-Atc",
  "select 'LAN-' || r.request_number, r.id from requests r join organizations o on o.id = r.org_id where o.slug = 'copperline-demo'"],
  { encoding: "utf8" }).trim().split("\n").map((l) => l.split("|")));
const browser = await chromium.launch();
async function as(person, fn) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/email/i).fill(`${person}@copperline.example`);
  await page.getByLabel(/password/i).first().fill("copperline-local-proto-688");
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await fn(page);
  await context.close();
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
await as("hannah.weiss", async (page) => {
  await page.goto(`${BASE}/requests/${ids["LAN-3"]}?v=4`);
  await page.getByRole("tab", { name: "Journey" }).click();
  await page.waitForTimeout(800);
  await shot(page, "lan3-journey");
  await page.getByRole("tab", { name: /Conversation/ }).click();
  await page.waitForTimeout(800);
  await shot(page, "lan3-conversation");
});
await as("lucas.ferreira", async (page) => {
  await page.goto(`${BASE}/requests/${ids["LAN-9"]}?v=4`);
  await page.getByRole("tab", { name: /Conversation/ }).click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Record release" }).first().click();
  await page.waitForTimeout(1500);
  console.log("Record release from Conversation, selected tab:", await page.evaluate(() => [document.querySelector('[role=tab][aria-selected=true]')?.textContent, Boolean(document.querySelector('[role=dialog]')), document.activeElement?.outerHTML.slice(0, 120)]));
  await shot(page, "lan9-record-release");
});
await as("priya.raman", async (page) => {
  await page.goto(`${BASE}/requests/${ids["LAN-21"]}?v=4`);
  await page.getByRole("tab", { name: "Journey" }).click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /Add PRD/ }).first().click();
  await page.waitForTimeout(1500);
  console.log("Add PRD from Journey, selected tab:", await page.evaluate(() => [document.querySelector('[role=tab][aria-selected=true]')?.textContent, Boolean(document.querySelector('[role=dialog]')), document.activeElement?.outerHTML.slice(0, 120)]));
  await shot(page, "lan21-add-prd");
});
await browser.close();
