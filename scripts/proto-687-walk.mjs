// PROTOTYPE (#687), throwaway: signs in through the real form as each role and screenshots the four directions' bars
// on the Request page and in the list's preview. Needs scripts/proto-687.sh serving on :3687 and REQUESTS (JSON of
// {"LAN-n": "<id>"}). Screenshots go to OUT (outside git).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:3687";
const OUT = process.env.OUT;
const REQUESTS = JSON.parse(process.env.REQUESTS);
const PASSWORD = "copperline-local-proto-687";
mkdirSync(OUT, { recursive: true });

// Who looks at what: each Request at the stage where this person's bar differs most.
const WALK = [
  ["priya", ["LAN-22", "LAN-12", "LAN-11", "LAN-5", "LAN-3"]],
  ["hannah", ["LAN-22", "LAN-14", "LAN-18", "LAN-3"]],
  ["daniel", ["LAN-11", "LAN-8", "LAN-12"]],
  ["lucas", ["LAN-6"]],
  ["sofia", ["LAN-22", "LAN-12"]],
];
const WIDTHS = (process.env.WIDTHS ?? "1440").split(",").map(Number);
const VARIANTS = (process.env.VARIANTS ?? "1,2,3,4").split(",").map(Number);

const browser = await chromium.launch();
for (const [who, codes] of WALK) {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(who)) continue;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/login`);
  await page
    .getByLabel(/email/i)
    .fill(
      `${who === "priya" ? "priya.raman" : who === "hannah" ? "hannah.weiss" : who === "daniel" ? "daniel.okafor" : who === "lucas" ? "lucas.ferreira" : "sofia.marin"}@copperline.example`,
    );
  await page
    .getByLabel(/password/i)
    .first()
    .fill(PASSWORD);
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });
  for (const width of process.env.NOPAGE ? [] : WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const code of codes) {
      for (const v of VARIANTS) {
        await page.goto(`${BASE}/requests/${REQUESTS[code]}?v=${v}`);
        await page.locator("[data-slot=page-strip]").first().waitFor();
        await page.waitForTimeout(700);
        await page.screenshot({
          path: `${OUT}/page-${who}-${code}-w${width}-v${v}.png`,
          clip: { x: 0, y: 0, width, height: 420 },
        });
      }
    }
  }
  if (process.env.PREVIEW) {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const code of codes) {
      for (const v of VARIANTS) {
        await page.evaluate((value) => sessionStorage.setItem("proto687", value), String(v));
        await page.goto(`${BASE}/?v=${v}`);
        const row = page.locator(`[data-request-id="${REQUESTS[code]}"]`).first();
        await row.waitFor({ timeout: 15000 }).catch(() => {});
        await row.click().catch(() => {});
        const peek = page.locator(`[data-detail-peek][data-request-id="${REQUESTS[code]}"]`);
        await peek.locator("[data-slot=page-strip]").waitFor({ timeout: 15000 });
        await page.waitForTimeout(800);
        // The bar, and under it the title block where "Under the title" puts the actions.
        const bar = await peek.locator("[data-slot=page-strip]").boundingBox();
        const title = await peek.locator("[data-detail-title]").boundingBox();
        const bottom = Math.max(bar.y + bar.height, title ? title.y + title.height + 8 : 0);
        await page.screenshot({
          path: `${OUT}/preview-${who}-${code}-v${v}.png`,
          clip: { x: bar.x, y: bar.y, width: bar.width, height: bottom - bar.y },
        });
      }
    }
  }
  console.log(who, errors.length ? `console errors:\n  ${[...new Set(errors)].join("\n  ")}` : "no console errors");
  await context.close();
}
await browser.close();
