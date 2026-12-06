import { expect, test, type Locator, type Page } from "@playwright/test";

import { provisionAndSignIn } from "./helpers/auth";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { withE2EDatabase } from "./helpers/database";
import { createTestUser, deleteTestUser } from "./helpers/test-user";

// #526 (#492): choosing a metric, for the primary metric or a guardrail, opens one popup over the Request form. Focus
// stays in the search while the keys move a highlight; the list keeps its height whatever is typed; "Add 'X'" replaces
// the list in the same popup. #528: Add is one page, and a name the library has offers "Use this metric".

/** A long library, so the list scrolls and Page Down has somewhere to go. */
const LIBRARY = Array.from({ length: 24 }, (_, index) => ({
  name: `Popup step ${String(index + 1).padStart(2, "0")} completion rate`,
  howCounted: `Share of people who finish popup step ${index + 1}, within the measurement window.`,
}));

async function seedLibrary(orgId: string, userId: string) {
  await withE2EDatabase(async (sql) => {
    for (const { name, howCounted } of LIBRARY)
      await sql`
        INSERT INTO metric_definitions (org_id, name, unit, how_counted, created_by)
        VALUES (${orgId}, ${name}, 'percent', ${howCounted}, ${userId})
      `;
  });
}

/** The popup's height and its list area's, as laid out (the opening spring scales the box, not the layout). */
const height = (popup: Locator) =>
  popup.evaluate((element) => {
    const list = element.querySelector('[role="listbox"]')?.parentElement;
    return [(element as HTMLElement).offsetHeight, list?.offsetHeight];
  });
/** The row Enter would pick: the search names it as its active descendant. */
const highlighted = async (search: Locator, list: Locator) => {
  const id = await search.getAttribute("aria-activedescendant");
  return id ? list.locator(`[id="${id}"]`).getAttribute("aria-label") : null;
};

async function openComposer(page: Page) {
  await page.goto("/");
  await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
  await page.keyboard.press("c");
  const composer = page.getByRole("dialog", { name: "New Request" });
  await composer.getByRole("radio", { name: "Metric", exact: true }).click();
  return composer;
}

test("#526: the metric popup searches, moves a highlight with the keys, adds in place, and serves guardrails", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const user = await createTestUser("metric-popup");
  try {
    const orgId = await provisionAndSignIn(page, user, { name: "Mia Metricpopup", workspaceName: "Metric popup" });
    await seedLibrary(orgId, user.id);
    const composer = await openComposer(page);
    const field = composer.getByRole("combobox", { name: "Metric", exact: true });
    const popup = page.getByRole("dialog", { name: "Choose a metric", exact: true });
    const search = popup.getByRole("combobox", { name: "Search the Metrics library" });
    const list = popup.getByRole("listbox", { name: "Metrics", exact: true });
    const option = (name: string) => list.getByRole("option", { name, exact: true });

    await test.step("the field reads “Choose a metric”, and opens a popup listing the library", async () => {
      await expect(field).toHaveText("Choose a metric");
      await field.click();
      await expect(popup).toBeVisible();
      await expect(popup).toContainText("From your workspace’s Metrics library.");
      await expect(search).toBeFocused();
      // The rows: name, how it's counted, unit. Only Metric definitions, never the Pass/fail check.
      await expect(option(LIBRARY[0].name)).toContainText(LIBRARY[0].howCounted);
      await expect(option(LIBRARY[0].name)).toContainText("Percentage");
      await expect(list.getByRole("option", { name: "Pass/fail check" })).toHaveCount(0);
      // The footer counts the library and links to it in a new tab.
      const footer = popup.getByText(/^\d+ in the Metrics library$/);
      const count = Number((await footer.textContent())!.split(" ")[0]);
      expect(count).toBeGreaterThanOrEqual(LIBRARY.length);
      await expect(list.getByRole("option")).toHaveCount(count);
      const link = popup.getByRole("link", { name: /^Metrics library/ });
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("href", "/settings/metrics");
      await page.screenshot({ path: test.info().outputPath("526-list.png") });
    });

    const full = await height(popup);
    expect(full[1]).toBeGreaterThan(0);
    const rows = await list.getByRole("option").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")));

    await test.step("↑ ↓, Page Up/Down and Home/End move the highlight while focus stays in the search", async () => {
      expect(await highlighted(search, list)).toBe(rows[0]);
      await page.keyboard.press("ArrowDown");
      expect(await highlighted(search, list)).toBe(rows[1]);
      await page.keyboard.press("PageDown");
      expect(await highlighted(search, list)).toBe(rows[9]);
      await page.keyboard.press("PageUp");
      expect(await highlighted(search, list)).toBe(rows[1]);
      await page.keyboard.press("End");
      expect(await highlighted(search, list)).toBe(rows.at(-1));
      await page.keyboard.press("ArrowDown");
      expect(await highlighted(search, list)).toBe(rows.at(-1));
      await page.keyboard.press("Home");
      expect(await highlighted(search, list)).toBe(rows[0]);
      await page.keyboard.press("ArrowUp");
      expect(await highlighted(search, list)).toBe(rows[0]);
      await expect(search).toBeFocused();
    });

    await test.step("typing filters without changing the height; Enter picks the highlight and closes", async () => {
      await search.fill("popup step 1");
      await expect(list.getByRole("option")).toHaveCount(10);
      expect(await height(popup)).toEqual(full);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      expect(await highlighted(search, list)).toBe(LIBRARY[11].name);
      await page.keyboard.press("Enter");
      await expect(popup).toBeHidden();
      await expect(field).toHaveText(LIBRARY[11].name);
      await expect(field).toBeFocused();
    });

    await test.step("Escape on the list leaves the form unchanged, even after typing", async () => {
      await field.click();
      await expect(option(LIBRARY[11].name)).toHaveAttribute("aria-selected", "true");
      await search.fill("nothing is called this");
      await expect(
        list.getByRole("option", { name: "Add “nothing is called this” to the Metrics library" }),
      ).toBeVisible();
      expect(await height(popup)).toEqual(full);
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
      await expect(composer).toBeVisible();
      await expect(field).toHaveText(LIBRARY[11].name);
      // × too.
      await field.click();
      await search.fill(LIBRARY[0].name);
      await popup.getByRole("button", { name: "Close dialog" }).click();
      await expect(popup).toBeHidden();
      await expect(field).toHaveText(LIBRARY[11].name);
    });

    const adding = page.getByRole("dialog", { name: "Add a metric", exact: true });
    await test.step("“Add 'X'” replaces the list in the same popup; Cancel and Escape return with the search kept", async () => {
      await field.click();
      await search.fill("Refunds requested");
      await list.getByRole("option", { name: "Add “Refunds requested” to the Metrics library" }).click();
      await expect(adding).toBeVisible();
      await expect(adding).toContainText("Saved to your Metrics library and chosen for this Request.");
      await expect(adding.getByRole("radio", { name: "How many times?" })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("526-add.png") });
      await expect(popup).toHaveCount(0);
      await expect(adding.getByRole("listbox")).toHaveCount(0);
      await expect(page.getByRole("dialog")).toHaveCount(2);
      await adding.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(popup).toBeVisible();
      await expect(search).toHaveValue("Refunds requested");
      await expect(search).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(adding).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popup).toBeVisible();
      await expect(search).toHaveValue("Refunds requested");
      await expect(composer).toBeVisible();
    });

    const name = adding.getByRole("textbox", { name: "Name", exact: true });
    await test.step("Add is one page: four questions, the answers that need words, defaults behind “Change”", async () => {
      await page.keyboard.press("Enter");
      await expect(adding.getByRole("radio")).toHaveCount(4);
      await expect(adding).toContainText("60 of 100 people who open checkout go on to pay. That’s 60%.");
      await expect(adding).not.toContainText("→");
      await adding.getByRole("radio", { name: "How many times?" }).click();
      await expect(name).toHaveValue("Refunds requested");
      await expect(
        adding.getByText("Say what it counts, like “Checkout completion rate”.", { exact: true }),
      ).toBeVisible();
      await expect(
        adding.getByText(
          "You don’t need any numbers yet. You’ll enter them on the Request. Lane doesn’t collect them for you.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(adding.getByRole("textbox")).toHaveCount(2);
      await expect(adding.getByText("Counting every time it happens.", { exact: true })).toBeVisible();
      await adding.getByRole("button", { name: "Change", exact: true }).click();
      await adding.getByRole("combobox", { name: "Count", exact: true }).click();
      await page.getByRole("option", { name: "Once per person" }).click();
      await expect(adding.getByText("Counting each person once.", { exact: true })).toBeVisible();
      await adding.getByRole("textbox", { name: "Count one each time" }).fill("A refund is asked for");
      await expect(adding.getByRole("region", { name: "Definition preview" })).toContainText(
        "Number of people for whom “A refund is asked for” happens. Each person counts once.",
      );
      await expect(adding).not.toContainText("× 100");
      await page.screenshot({ path: test.info().outputPath("528-add.png") });
    });

    await test.step("saving adds the metric, picks it and closes the popup", async () => {
      await adding.getByRole("button", { name: "Add metric", exact: true }).click();
      await expect(adding).toBeHidden();
      await expect(field).toHaveText("Refunds requested");
    });

    await test.step("a name the library has offers “Use this metric”, which picks it and adds nothing", async () => {
      await field.click();
      await search.fill("Something else entirely");
      await page.keyboard.press("Enter");
      await adding.getByRole("radio", { name: "What share of a group?" }).click();
      await name.fill(LIBRARY[5].name.toUpperCase());
      await expect(adding.getByText("Your team already measures this.", { exact: true })).toBeVisible();
      await expect(adding).toContainText(LIBRARY[5].howCounted);
      await expect(adding.getByRole("button", { name: "Add metric", exact: true })).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("528-use-this-metric.png") });
      await adding.getByRole("button", { name: "Use this metric", exact: true }).click();
      await expect(adding).toBeHidden();
      await expect(field).toHaveText(LIBRARY[5].name);
      const copies = await withE2EDatabase(
        (sql) =>
          sql`SELECT id FROM metric_definitions WHERE org_id = ${orgId} AND lower(name) = lower(${LIBRARY[5].name})`,
      );
      expect(copies).toHaveLength(1);
    });

    await test.step("a guardrail uses the same popup, titled “Choose a guardrail metric”", async () => {
      await composer.getByRole("button", { name: "Add guardrail", exact: true }).click();
      const guardrail = composer.getByRole("region", { name: "Guardrail 1" });
      const guardrailField = guardrail.getByRole("combobox", { name: "Guardrail metric", exact: true });
      await expect(guardrailField).toHaveText("Choose a metric");
      await guardrailField.click();
      const guardrailPopup = page.getByRole("dialog", { name: "Choose a guardrail metric", exact: true });
      await expect(guardrailPopup).toBeVisible();
      expect(await height(guardrailPopup)).toEqual(full);
      await expect(guardrailPopup.getByRole("combobox", { name: "Search the Metrics library" })).toBeFocused();
      await guardrailPopup
        .getByRole("listbox", { name: "Guardrail metrics", exact: true })
        .getByRole("option", { name: LIBRARY[3].name, exact: true })
        .click();
      await expect(guardrailPopup).toBeHidden();
      await expect(guardrailField).toHaveText(LIBRARY[3].name);
      await expect(field).toHaveText(LIBRARY[5].name);
    });
  } finally {
    await cleanupTestWorkspace(user.id).catch(() => {});
    await deleteTestUser(user.id).catch(() => {});
  }
});
