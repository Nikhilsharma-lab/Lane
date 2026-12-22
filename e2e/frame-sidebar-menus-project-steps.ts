import { expect } from "@playwright/test";

import { e2eDatabase } from "./helpers/cleanup";
import {
  LONG_PROJECT,
  WORKSPACE,
  accountButton,
  expectWholeName,
  hydrated,
  row,
  sidebar,
  type FrameWalk,
} from "./frame-sidebar-menus-fixtures";

export async function nameFitsWhole({ page, testInfo, admin, request }: FrameWalk) {
  await expectWholeName(page, "Priya Raman", testInfo, "admin");
  const sql = e2eDatabase();
  const long = "Priyanka Ramanathan-Venkataraman";
  try {
    await sql`update profiles set full_name = ${long} where id = ${admin.id}`;
    await page.reload();
    await hydrated(page);
    const name = accountButton(page).getByText(long, { exact: true });
    expect(await name.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    await name.hover();
    await expect(page.getByRole("tooltip")).toHaveText(long);
    await page.mouse.move(800, 600);
  } finally {
    await sql`update profiles set full_name = 'Priya Raman' where id = ${admin.id}`;
    await sql.end();
  }
  await page.reload();
  await expect(row(page, request.id)).toBeVisible({ timeout: 60_000 });
  await hydrated(page);
}

export async function newProjectReadsOnce({ page }: FrameWalk) {
  const newProject = sidebar(page).getByRole("button", { name: "New Project", exact: true });
  await sidebar(page).getByRole("button", { name: "Projects", exact: true }).focus();
  for (
    let presses = 0;
    presses < 12 && !(await newProject.evaluate((node) => node === document.activeElement));
    presses += 1
  )
    await page.keyboard.press("Tab");
  await expect(newProject).toBeFocused();
  await expect(newProject).toHaveAccessibleName("New Project");
  // The button's own text stays invisible: only the label beside it is drawn.
  expect(await newProject.evaluate((node) => getComputedStyle(node).color)).toBe("rgba(0, 0, 0, 0)");
  await expect(newProject.locator("xpath=ancestor::form[1]")).toHaveScreenshot("new-project-keyboard-focus.png", {
    animations: "disabled",
  });
}

export async function duplicateNameRefused({ page, testInfo }: FrameWalk) {
  await page.keyboard.press("Enter");
  const field = sidebar(page).getByRole("textbox", { name: "Project name" });
  await expect(field).toBeFocused();
  await field.fill("checkout");
  await field.press("Enter");
  // A development server compiles the action on its first call.
  await expect(sidebar(page).getByRole("alert")).toContainText(
    "A Project called Checkout already exists. Choose another name.",
    { timeout: 45_000 },
  );
  await expect(field).toHaveAccessibleDescription(/A Project called Checkout already exists\. Choose another name\./);
  await expect(field).toHaveValue("checkout");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(sidebar(page).getByRole("link", { name: "Checkout", exact: true })).toHaveCount(1);
  await page.screenshot({
    path: testInfo.outputPath("A19-duplicate-1440.png"),
    clip: { x: 0, y: 0, width: 260, height: 460 },
  });
}

export async function counterNearLimit({ page, testInfo }: FrameWalk) {
  const field = sidebar(page).getByRole("textbox", { name: "Project name" });
  await field.fill("a".repeat(60));
  await expect(sidebar(page).getByText(/characters? left/)).toHaveCount(0);
  await field.fill("a".repeat(70));
  await expect(sidebar(page).getByText("10 characters left").first()).toBeVisible();
  await field.pressSequentially("b".repeat(15));
  await expect(field).toHaveValue("a".repeat(70) + "b".repeat(10));
  await expect(sidebar(page).getByText("No characters left").first()).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("A110-counter-1440.png"),
    clip: { x: 0, y: 0, width: 260, height: 460 },
  });
  await field.press("Escape");
}

export async function pickerPicksExisting({ page }: FrameWalk) {
  await page.locator("#lane-main").focus();
  await page.keyboard.press("c");
  const composer = page.getByRole("dialog", { name: "New Request", exact: true });
  await expect(composer).toBeVisible();
  await composer.locator("#intake-project").click();
  const picker = page.getByRole("dialog", { name: "Choose a Project", exact: true });
  await picker.getByRole("button", { name: "New Project", exact: true }).click();
  const field = picker.getByRole("textbox", { name: "Project name", exact: true });
  await field.fill("CHECKOUT");
  await picker.getByRole("button", { name: "Create Project", exact: true }).click();
  await expect(picker).toBeHidden({ timeout: 45_000 });
  await expect(composer.locator("#intake-project")).toHaveAccessibleName("Project: Checkout");
  await expect(page.getByRole("alert").filter({ hasText: "already exists" })).toHaveCount(0);
  // Still one Checkout, in the picker and, once the composer closes, in the sidebar.
  await composer.locator("#intake-project").click();
  await expect(picker.getByRole("option", { name: "Checkout", exact: true })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(composer).toBeHidden();
  await expect(sidebar(page).getByRole("link", { name: "Checkout", exact: true })).toHaveCount(1);
}

export async function trailCutsWorkspaceFirst({ page, testInfo, request }: FrameWalk) {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(`/requests/${request.id}`);
  const trail = page.getByRole("navigation", { name: "Breadcrumb" }).first();
  const workspace = trail.getByRole("link", { name: WORKSPACE });
  const project = trail.getByRole("link", { name: LONG_PROJECT });
  await expect(project).toBeVisible({ timeout: 30_000 });
  // #696: the long Project is cut here, so the workspace has already given up its width; the code is whole.
  expect(await project.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  expect(await workspace.evaluate((node) => node.scrollWidth - node.getBoundingClientRect().width)).toBeGreaterThan(1);
  const code = trail.locator('[aria-current="page"] > *');
  expect(await code.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  await page
    .locator("[data-slot=page-strip]")
    .first()
    .screenshot({ path: testInfo.outputPath("trail-1024.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(row(page, request.id)).toBeVisible();
}
