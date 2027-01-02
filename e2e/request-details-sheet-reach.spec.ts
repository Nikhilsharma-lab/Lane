/**
 * The Request page's Details sheet on a phone (#635, Arc's bottom sheet through Lane's adaptive popup). The sheet's
 * box runs 160px below the screen on purpose: Arc's extension, so an upward stretch never shows a gap under it. What
 * must hold is that its scrolling content ends on the screen, above the home indicator, so the last item of a long
 * panel can be scrolled fully into sight. Measured once the sheet's motion has settled.
 */
import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";
import { expect, test } from "./helpers/test";

const PHONES = [
  { width: 390, height: 800 },
  { width: 375, height: 667 },
];
/** An iPhone's home indicator. */
const HOME_INDICATOR = 34;
const LONG = "and the receipt arrives twice when the card is saved from the checkout page on a phone";

const bar = (page: Page) => page.locator('[data-slot="page-strip"]').first();

/** The sheet's box, once two looks a frame apart agree. */
async function settledBox(sheet: Locator) {
  let last = "";
  await expect
    .poll(
      async () => {
        const box = await sheet.boundingBox();
        const now = JSON.stringify(box && [Math.round(box.y), Math.round(box.height)]);
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [100], timeout: 10_000 },
    )
    .toBe(true);
  return (await sheet.boundingBox())!;
}

test("the Details sheet on a phone scrolls its last item fully into sight, above the home indicator", async ({
  browser,
}, info) => {
  test.setTimeout(240_000);
  const team = await createRoleWorkspace(browser, "Details Sheet Reach", ["admin"]);
  try {
    const { admin } = team.people;
    const orgId = team.orgId;
    const id = await seedRoleRequest(orgId, admin, `Checkout asks for the card again ${LONG}`, { prd: true });
    await withE2EDatabase(async (sql) => {
      // A long Requester card, many labels, several follow-ups and a full "Their other Requests".
      await sql`update profiles set full_name = ${"Adaeze Oluwaseun-Montgomery Fitzwilliam of Harbourside"} where id = ${admin.id}`;
      const labels = Array.from({ length: 12 }, (_, index) => ({
        id: randomUUID(),
        org_id: orgId,
        name: `Checkout label ${index + 1} for returning customers`,
        colour: "blue",
        created_by: admin.id,
      }));
      await sql`insert into workspace_labels ${sql(labels)}`;
      await sql`update requests set label_keys = ${labels.map((label) => label.id)} where id = ${id}`;
      const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
      await sql`update requests set created_at = ${minutesAgo(60)} where id = ${id}`;
      const request = (title: string, followUpOf: string | null, at: number) => ({
        org_id: orgId,
        title,
        description: "Seeded by request-details-sheet-reach.spec.ts",
        created_by: admin.id,
        follow_up_of: followUpOf,
        created_at: minutesAgo(at),
      });
      await sql`insert into requests ${sql([1, 2, 3, 4].map((n) => request(`Follow-up ${n} ${LONG}`, id, 50 - n)))}`;
      // Newest first, the panel shows Other 6 to Other 2; Other 2 is its last item.
      await sql`insert into requests ${sql([1, 2, 3, 4, 5, 6].map((n) => request(`Other ${n} ${LONG}`, null, 20 - n)))}`;
    });

    for (const viewport of PHONES) {
      const context = await browser.newContext({
        storageState: await admin.page.context().storageState(),
        viewport,
        hasTouch: true,
        isMobile: true,
      });
      try {
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: HOME_INDICATOR } });
        await page.goto(`/requests/${id}`);
        await expect(page.locator("html")).toHaveAttribute("data-popup-sheet", "ready");
        await bar(page).getByRole("button", { name: "Show details" }).tap();
        const sheet = page.getByRole("dialog", { name: "Details" });
        await expect(sheet).toBeVisible();
        const box = await settledBox(sheet);
        const last = sheet.getByRole("region", { name: "Their other Requests" }).getByRole("link").last();
        await expect(sheet.getByRole("region", { name: "Their other Requests" }).getByRole("link")).toHaveCount(5);
        await expect(last).toContainText("Other 2");

        // Scroll the sheet's content to its end, as a person's swipe would.
        const scroller = await last.evaluateHandle((item) => {
          let node = item.parentElement;
          while (
            node &&
            !(/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight)
          )
            node = node.parentElement;
          return node!;
        });
        await scroller.evaluate((node) => node.scrollTo({ top: node.scrollHeight }));
        const measured = await page.evaluate(
          ([scrollerNode, item]) => {
            const probe = document.createElement("div");
            probe.style.paddingBottom = "env(safe-area-inset-bottom, 0px)";
            document.body.append(probe);
            const inset = parseFloat(getComputedStyle(probe).paddingBottom);
            probe.remove();
            const area = (scrollerNode as Element).getBoundingClientRect();
            return {
              inset,
              screen: window.innerHeight,
              areaBottom: area.bottom,
              itemBottom: (item as Element).getBoundingClientRect().bottom,
            };
          },
          [scroller, await last.elementHandle()] as const,
        );
        await page.screenshot({ path: info.outputPath(`details-sheet-${viewport.width}x${viewport.height}.png`) });
        info.annotations.push({
          type: `${viewport.width}x${viewport.height}`,
          description: `sheet top ${Math.round(box.y)}, box bottom ${Math.round(box.y + box.height)}; scrolling area ends ${Math.round(measured.areaBottom)}, last item ends ${Math.round(measured.itemBottom)}; screen ${measured.screen}, inset ${measured.inset}`,
        });

        const { width, height } = viewport;
        expect(measured.inset, "the home indicator's safe area is emulated").toBe(HOME_INDICATOR);
        expect(Math.round(box.width), `the sheet is the screen's width at ${width}`).toBeGreaterThanOrEqual(width - 2);
        expect(Math.round(box.y + box.height), "the sheet meets the bottom of the screen").toBeGreaterThanOrEqual(
          height,
        );
        expect(measured.areaBottom, "the scrolling area ends above the home indicator").toBeLessThanOrEqual(
          height - HOME_INDICATOR + 0.5,
        );
        expect(measured.itemBottom, "the last item scrolls fully into the scrolling area").toBeLessThanOrEqual(
          measured.areaBottom + 0.5,
        );
        await expect(last).toBeInViewport({ ratio: 1 });
      } finally {
        await context.close();
      }
    }
  } finally {
    await team.close();
  }
});
