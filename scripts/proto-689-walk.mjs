// PROTOTYPE (#689), throwaway: signs in through the real form as one person and takes full-page screenshots of the
// four side panel directions, on the Request page (1440 light and dark, 390 light) and in the list's preview
// (1440 light). Needs scripts/proto-689.sh serving on :3689; it finds the Requests' ids in the database it seeded
// (.proto-689-db). Screenshots go to ~/Documents/Work/lane-build-notes/proto-689/<role>/ (outside git).
//
//   node scripts/proto-689-walk.mjs                   Priya (Admin), every direction, every Request
//   ROLE=sofia VARIANTS=1 CODES=LAN-23 NOPREVIEW=1 node scripts/proto-689-walk.mjs
//
// ROLE is a Copperline first name: priya (Admin); hannah, daniel, mei, lucas, ana (Member); omar, sofia (Viewer).
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const BASE = "http://localhost:3689";
const PASSWORD = "copperline-local-proto-689";
const PEOPLE = {
  priya: "priya.raman",
  hannah: "hannah.weiss",
  daniel: "daniel.okafor",
  mei: "mei.tanaka",
  lucas: "lucas.ferreira",
  ana: "ana.lima",
  omar: "omar.haddad",
  sofia: "sofia.marin",
};
const ROLE = process.env.ROLE ?? "priya";
if (!PEOPLE[ROLE]) throw new Error(`ROLE must be one of ${Object.keys(PEOPLE).join(", ")}.`);
const OUT = path.join(homedir(), "Documents/Work/lane-build-notes/proto-689", ROLE);
mkdirSync(OUT, { recursive: true });

// Closed with five follow-ups (one doubled in Other Requests), a follow-up with its own follow-up, every label,
// a Requester with no other Requests, Measuring, a long title with no one assigned.
const CODES = (process.env.CODES ?? "LAN-3,LAN-26,LAN-23,LAN-27,LAN-5,LAN-22").split(",");
const VARIANTS = (process.env.VARIANTS ?? "1,2,3,4").split(",").map(Number);
const SHOTS = [
  [1440, "light"],
  [1440, "dark"],
];

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const db = readFileSync(path.join(root, ".proto-689-db"), "utf8").trim();
const ids = Object.fromEntries(
  execFileSync(
    "psql",
    [
      `postgresql://nikhilsharma@localhost:5432/${db}`,
      "-Atc",
      "select 'LAN-' || r.request_number, r.id from requests r join organizations o on o.id = r.org_id where o.slug = 'copperline-demo'",
    ],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .map((line) => line.split("|")),
);

// The app scrolls inside its shell, so a full-page screenshot would stop at the viewport. Grow the viewport by the
// most any scroller under `scope` hides, take the shot, then put the viewport back.
async function fullShot(page, file, width, scope) {
  const hidden = await page.evaluate((selector) => {
    let most = 0;
    for (const el of document.querySelectorAll(`${selector}, ${selector} *`)) {
      const { overflowY } = getComputedStyle(el);
      if (overflowY === "auto" || overflowY === "scroll") most = Math.max(most, el.scrollHeight - el.clientHeight);
    }
    return Math.max(most, document.documentElement.scrollHeight - window.innerHeight);
  }, scope);
  await page.setViewportSize({ width, height: 900 + Math.min(hidden, 15000) });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, file), fullPage: true });
  await page.setViewportSize({ width, height: 900 });
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const page = await context.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
page.setDefaultTimeout(60000);

await page.goto(`${BASE}/login`);
await page.getByLabel(/email/i).fill(`${PEOPLE[ROLE]}@copperline.example`);
await page
  .getByLabel(/password/i)
  .first()
  .fill(PASSWORD);
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /^sign in$/i }).click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60000 });

const theme = async (scheme) => {
  await page.emulateMedia({ colorScheme: scheme });
  await page.evaluate((value) => localStorage.setItem("theme", value), scheme);
};

let taken = 0;
for (const v of VARIANTS) {
  for (const code of CODES) {
    if (!ids[code]) throw new Error(`No ${code} in ${db}. Run scripts/proto-689.sh first.`);
    for (const [width, scheme] of SHOTS) {
      await page.setViewportSize({ width, height: 900 });
      await theme(scheme);
      await page.goto(`${BASE}/requests/${ids[code]}?v=${v}`);
      await page.locator("[data-detail-title]").first().waitFor();
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(700);
      await fullShot(page, `v${v}-${code}-${width}-${scheme}.png`, width, "main");
      taken++;
    }
    // 390: the panel opens in the bottom sheet from the bar's toggle.
    await page.setViewportSize({ width: 390, height: 844 });
    await theme("light");
    await page.goto(`${BASE}/requests/${ids[code]}?v=${v}`);
    await page.locator("[data-detail-title]").first().waitFor();
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.locator("[data-detail-panel-toggle]:visible").first().click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, `v${v}-${code}-390-sheet.png`) });
    taken++;
    if (!process.env.NOPREVIEW) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await theme("light");
      await page.goto(`${BASE}/?v=${v}`);
      const row = page.locator(`[role=row][data-request-id="${ids[code]}"]`).first();
      await row.waitFor({ timeout: 30000 });
      await row.click();
      const peek = page.locator(`[data-detail-peek][data-request-id="${ids[code]}"]`);
      await peek.locator("[data-detail-title]").waitFor();
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(800);
      await fullShot(page, `v${v}-${code}-preview1440-light.png`, 1440, `[data-detail-peek]`);
      taken++;
    }
    console.log(`v${v} ${code}`);
  }
}
console.log(`${taken} screenshots in ${OUT}`);
console.log(errors.length ? `console errors:\n  ${[...new Set(errors)].join("\n  ")}` : "no console errors");
await browser.close();
