import { expect, test, type Locator, type Page } from "@playwright/test";

import { createRoleWorkspace, hydrated } from "./helpers/role-workspace";
import { contrastRatio } from "./theme-parity/contrast";

// #531 (#510): Settings → Metrics' "Standard metrics" group, one switch per Standard metric, saved as it flips. A
// switch hides that Standard metric from the person's own metric popup at once, and from nothing else: Settings'
// Add metric still lists it, and a teammate's popup still offers it. Viewers don't see the group.

const SEVEN = [
  "Task completion rate",
  "Time on task",
  "Error rate",
  "Conversion rate",
  "Feature adoption rate",
  "CSAT",
  "Retention rate",
];

/** The New Request composer on the page as it is (no reload), on its Metric card, with the metric popup open. */
async function openMetricPopup(page: Page) {
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
  await page.keyboard.press("c");
  const composer = page.getByRole("dialog", { name: "New Request" });
  await composer.getByRole("radio", { name: "Metric", exact: true }).click();
  await composer.getByRole("combobox", { name: "Metric", exact: true }).click();
  const popup = page.getByRole("dialog", { name: "Choose a metric", exact: true });
  const standards = popup.getByRole("listbox", { name: "Metrics", exact: true }).getByRole("group", {
    name: "Standard metrics",
  });
  await expect(standards).toBeVisible();
  return { composer, popup, standards };
}

/** What an Arc switch paints: its "on" fill, its thumb, and the theme's accent, all as computed colours. */
const switchPaint = (control: Locator) =>
  control.evaluate((node) => {
    const track = node.firstElementChild as Element;
    const probe = document.createElement("span");
    probe.style.backgroundColor = "var(--accent)";
    document.body.append(probe);
    const accent = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return {
      on: getComputedStyle(track, "::before").backgroundColor,
      thumb: getComputedStyle(track.firstElementChild as Element).backgroundColor,
      accent,
    };
  });

const standardNames = (standards: ReturnType<Page["getByRole"]>) =>
  standards.getByRole("option").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));

test("#531: a Standard metric switch hides it from the person's own popup at once, and nowhere else", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const workspace = await createRoleWorkspace(browser, "Standard switches", ["admin", "member", "viewer"]);
  try {
    const { admin, member, viewer } = workspace.people;
    const page = member.page;
    const group = page.getByRole("region", { name: "Standard metrics" });
    const csat = group.getByRole("switch", { name: "CSAT", exact: true });

    await test.step("a Member sees seven switches under Metric definitions, all on, with #510's line", async () => {
      await page.goto("/settings/metrics");
      await expect(group).toContainText(
        "Shown under your Metrics library when you choose a metric on a Request. Only you see these choices.",
      );
      const switches = group.getByRole("switch");
      await expect(switches).toHaveCount(7);
      expect(await switches.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")))).toEqual(
        SEVEN,
      );
      for (const name of SEVEN) await expect(group.getByRole("switch", { name, exact: true })).toBeChecked();
      await expect(group).toContainText("How many people answer 4 or 5 to “How satisfied are you?”");
      await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
      await group.scrollIntoViewIfNeeded();
      await group.screenshot({ path: test.info().outputPath("531-switches.png") });
    });

    await test.step("#544: an on switch paints Lane's accent, with a thumb that stands out, in light and dark", async () => {
      for (const mode of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: mode });
        await page.reload();
        if (mode === "dark") await expect(page.locator("html")).toHaveClass(/\bdark\b/);
        else await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
        await expect(csat).toBeChecked();
        const paint = await switchPaint(csat);
        expect(paint.on, `${mode}: the on fill is the accent`).toBe(paint.accent);
        // WCAG 1.4.11: a control's parts need 3:1 against what they sit on.
        expect(
          contrastRatio(paint.thumb, paint.on),
          `${mode}: thumb ${paint.thumb} on ${paint.on}`,
        ).toBeGreaterThanOrEqual(3);
      }
      await page.emulateMedia({ colorScheme: null });
      await page.reload();
    });

    await test.step("flipping CSAT off saves at once, with no Save, and stays off after a reload", async () => {
      await hydrated(csat);
      await csat.click();
      await expect(csat).not.toBeChecked();
      await expect(group.getByRole("alert")).toHaveCount(0);
      await expect
        .poll(async () => {
          await page.reload();
          return group.getByRole("switch", { name: "CSAT", exact: true }).getAttribute("aria-checked");
        })
        .toBe("false");
      await expect(group.getByRole("switch", { name: "Error rate", exact: true })).toBeChecked();
    });

    await test.step("the Member's popup leaves CSAT out at once, on the same page", async () => {
      const { composer, popup, standards } = await openMetricPopup(page);
      expect(await standardNames(standards)).toEqual(SEVEN.filter((name) => name !== "CSAT"));
      await standards.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath("531-popup.png") });
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
      await composer.getByRole("button", { name: "Close dialog" }).click();
      await expect(composer).toBeHidden();
    });

    await test.step("Settings' Add metric still lists CSAT", async () => {
      await page.getByRole("button", { name: "Add metric" }).click();
      const dialog = page.getByRole("dialog", { name: "Add metric" });
      await expect(dialog.getByRole("button", { name: /^CSAT / })).toBeVisible();
      await expect(dialog.getByRole("listitem").getByRole("button")).toHaveCount(8);
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();
    });

    await test.step("#544: switching CSAT back on reaches the composer already opened on this page, with no reload", async () => {
      // The composer was opened (and its Metrics library read) above; it stays mounted while closed.
      await hydrated(csat);
      const saved = page.waitForResponse(
        (response) => response.request().method() === "POST" && Boolean(response.request().headers()["next-action"]),
      );
      await csat.click();
      await saved;
      await expect(csat).toBeChecked();
      const { composer, popup, standards } = await openMetricPopup(page);
      await expect.poll(() => standardNames(standards)).toEqual(SEVEN);
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
      await composer.getByRole("button", { name: "Close dialog" }).click();
      await expect(composer).toBeHidden();
    });

    await test.step("an Admin's popup in the same workspace still offers all seven", async () => {
      await admin.page.goto("/settings/metrics");
      const { standards } = await openMetricPopup(admin.page);
      expect(await standardNames(standards)).toEqual(SEVEN);
    });

    await test.step("a Viewer sees no Standard metrics group", async () => {
      await viewer.page.goto("/settings/metrics");
      await expect(viewer.page.getByRole("region", { name: "Metric definitions" })).toBeVisible();
      await expect(viewer.page.getByRole("region", { name: "Standard metrics" })).toHaveCount(0);
      await expect(viewer.page.getByRole("switch")).toHaveCount(0);
    });

    await test.step("on a phone, each switch sits under its hint", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/settings/metrics");
      const hint = group.getByText("How many people answer 4 or 5 to “How satisfied are you?”");
      await csat.scrollIntoViewIfNeeded();
      const [hintBox, switchBox] = [await hint.boundingBox(), await csat.boundingBox()];
      expect(switchBox!.y).toBeGreaterThanOrEqual(hintBox!.y + hintBox!.height);
      await page.screenshot({ path: test.info().outputPath("531-phone.png"), fullPage: true });
    });
  } finally {
    await workspace.close();
  }
});
