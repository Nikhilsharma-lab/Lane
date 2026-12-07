import { expect, test, type Locator } from "@playwright/test";

import { provisionAndSignIn } from "./helpers/auth";
import { cleanupTestWorkspace } from "./helpers/cleanup";
import { withE2EDatabase } from "./helpers/database";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { height, LIBRARY, openComposer, seedLibrary } from "./request-metric-popup-fixtures";

// #526 (#492): choosing a metric, for the primary metric or a guardrail, opens one popup over the Request form. Focus
// stays in the search while the keys move a highlight; the list keeps its height whatever is typed; "Add 'X'" replaces
// the list in the same popup. #528: Add is one page, and a name the library has offers "Use this metric".

/** The row Enter would pick: the search names it as its active descendant. */
const highlighted = async (search: Locator, list: Locator) => {
  const id = await search.getAttribute("aria-activedescendant");
  return id ? list.locator(`[id="${id}"]`).getAttribute("aria-label") : null;
};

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
      // The field says whether it is open and names the popup it controls. The open popup hides the form from the
      // accessibility tree, so the field is found by its id there.
      const trigger = page.locator(`[id="${await field.getAttribute("id")}"]`);
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      await field.click();
      await expect(popup).toBeVisible();
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      await expect(popup).toHaveAttribute("id", (await trigger.getAttribute("aria-controls"))!);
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
      // #529: then the seven Standard metrics, in their own group.
      await expect(list.getByRole("option")).toHaveCount(count + 7);
      const standards = list.getByRole("group", { name: "Standard metrics" });
      await expect(standards).toContainText("Answer one question to add");
      await expect(standards.getByRole("option")).toHaveCount(7);
      await expect(list.getByRole("option").nth(count)).toHaveAccessibleName("Task completion rate");
      await standards.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath("529-group.png") });
      await popup.locator('[role="listbox"]').evaluate((node) => node.parentElement?.scrollTo({ top: 0 }));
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
      await expect(name).toHaveAccessibleDescription("Say what it counts, like “Checkout completion rate”.");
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

    // #529: a Standard metric asks its question in the same popup, suggests a name, and adds and picks the metric.
    const answering = (name: string) => page.getByRole("dialog", { name, exact: true });
    const completion = answering("Task completion rate");
    const task = completion.getByRole("textbox", { name: "Which task?" });
    const suggested = completion.getByRole("textbox", { name: "Name", exact: true });
    const preview = completion.getByRole("region", { name: "Definition preview" });
    await test.step("a Standard metric asks its question; Escape and Cancel return to the list with the search kept", async () => {
      await field.click();
      await search.fill("task completion");
      // Nothing in the library matches, so "Add 'X'" comes last, after the Standard metric.
      await expect(list.getByRole("option")).toHaveText([/^Task completion rate/, /^Add “task completion”/]);
      expect(await highlighted(search, list)).toBe("Task completion rate");
      await page.keyboard.press("Enter");
      await expect(completion).toBeVisible();
      await expect(completion).toContainText("Saved to your Metrics library and chosen for this Request.");
      await expect(task).toBeFocused();
      await expect(task).toHaveAccessibleDescription("Like checkout, or creating a project.");
      await expect(suggested).toHaveValue("");
      await page.keyboard.press("Escape");
      await expect(popup).toBeVisible();
      await expect(search).toHaveValue("task completion");
      await page.keyboard.press("Enter");
      await completion.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(popup).toBeVisible();
      await expect(search).toHaveValue("task completion");
      await expect(composer).toBeVisible();
    });

    await test.step("the name follows the answer until edited; the counting line shows before saving", async () => {
      await page.keyboard.press("Enter");
      await task.fill("Invoice upload");
      await expect(suggested).toHaveValue("Invoice upload task completion rate");
      await expect(suggested).toHaveAccessibleDescription("Suggested from your answer. You can change it.");
      await expect(preview).toContainText(
        "Percentage of people who start invoice upload and finish it, in the measurement period. Each person counts once.",
      );
      await suggested.fill("Invoice uploads finished");
      await task.fill("Invoice export");
      await expect(suggested).toHaveValue("Invoice uploads finished");
      await expect(suggested).not.toHaveAccessibleDescription(/Suggested from your answer/);
      await expect(preview).toContainText("start invoice export and finish it");
      await page.screenshot({ path: test.info().outputPath("529-question.png") });
      await page.keyboard.press("Escape");
    });

    await test.step("Time on task offers seconds or minutes; Retention rate's days reach the name and line", async () => {
      await search.fill("time on task");
      await page.keyboard.press("Enter");
      const time = answering("Time on task");
      await time.getByRole("textbox", { name: "Which task?" }).fill("Checkout");
      await expect(time.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Checkout time on task");
      await expect(time.getByRole("region", { name: "Definition preview" })).toContainText("in minutes.");
      await time.getByRole("button", { name: "Seconds", exact: true }).click();
      await expect(time.getByRole("region", { name: "Definition preview" })).toContainText(
        "Median time from starting checkout to finishing it, in seconds. Unfinished attempts don’t count.",
      );
      await page.keyboard.press("Escape");
      await search.fill("retention");
      await page.keyboard.press("Enter");
      const retention = answering("Retention rate");
      await retention.getByRole("textbox", { name: "After how many days?" }).fill("14");
      await expect(retention.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("14-day retention rate");
      await expect(retention.getByRole("region", { name: "Definition preview" })).toContainText(
        "the percentage who use it again 14 days later.",
      );
      await page.keyboard.press("Escape");
    });

    await test.step("saving adds an ordinary Metric definition, picks it and closes the popup", async () => {
      await search.fill("task completion");
      await page.keyboard.press("Enter");
      await task.fill("Checkout");
      await completion.getByRole("button", { name: "Add metric", exact: true }).click();
      await expect(completion).toBeHidden();
      await expect(field).toHaveText("Checkout task completion rate");
      const rows = await withE2EDatabase(
        (sql) =>
          sql`SELECT unit, how_counted FROM metric_definitions WHERE org_id = ${orgId} AND name = 'Checkout task completion rate'`,
      );
      expect(rows).toEqual([
        {
          unit: "percent",
          how_counted:
            "Percentage of people who start checkout and finish it, in the measurement period. Each person counts once.",
        },
      ]);
    });

    await test.step("the same answer again offers the metric the team already measures", async () => {
      await field.click();
      await search.fill("task completion");
      // The library's new metric matches too; the Standard metric is the second row.
      await expect(list.getByRole("option")).toHaveCount(2);
      await list.getByRole("option", { name: "Task completion rate", exact: true }).click();
      await task.fill("checkout");
      await expect(completion.getByText("Your team already measures this.", { exact: true })).toBeVisible();
      await expect(completion.getByRole("button", { name: "Add metric", exact: true })).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("529-already-measured.png") });
      await completion.getByRole("button", { name: "Use this metric", exact: true }).click();
      await expect(completion).toBeHidden();
      await expect(field).toHaveText("Checkout task completion rate");
      const copies = await withE2EDatabase(
        (sql) =>
          sql`SELECT id FROM metric_definitions WHERE org_id = ${orgId} AND lower(name) = 'checkout task completion rate'`,
      );
      expect(copies).toHaveLength(1);
    });
  } finally {
    await cleanupTestWorkspace(user.id).catch(() => {});
    await deleteTestUser(user.id).catch(() => {});
  }
});
