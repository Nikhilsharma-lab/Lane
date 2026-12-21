import { expect, test, type Locator, type Page } from "./helpers/test";
import { createRoleWorkspace, hydrated } from "./helpers/role-workspace";

/**
 * #637 and #638 (spec #631, #599, #606): Report a bug. The row sits in the sidebar's foot for every role while Bug
 * reports are on, and isn't there at all while they are off. The popup opens with the note focused, sends with
 * ⌘/Ctrl+Enter, keeps the text and says why when sending fails, and asks before a stray close drops what was typed.
 * Screenshots come by paste, drop and the file button, are refused with Lane's reasons, and upload on Send to the
 * local storage stand-in's addresses (src/lib/bug-report-storage.ts), which the spec answers with `page.route`.
 *
 * The app's switch decides which half runs: `LANE_BUG_REPORTS=1 LANE_GITHUB_ISSUES_TOKEN=made-up` in front of the
 * command for the "on" half, nothing for the "off" half. The "on" half runs only on a local database, where reports
 * file through the stand-in (src/lib/github-issues.ts) and nothing reaches GitHub.
 */
const ON = process.env.LANE_BUG_REPORTS === "1";
const LOCAL = process.env.LANE_E2E_LOCAL_DATABASE === "1";
const DISCARD = "Discard what you typed?";

const sidebar = (page: Page) => page.locator("#lane-sidebar");
const row = (page: Page) => sidebar(page).getByRole("button", { name: /^Report a bug/ });
const popup = (page: Page) => page.getByRole("dialog", { name: "Report a bug", exact: true });
const note = (page: Page) => popup(page).getByRole("textbox", { name: "What went wrong?" });

/** Pastes one PNG into the note, as a screenshot tool's clipboard holds it: a file and no text. */
async function pasteImage(page: Page, name: string) {
  await note(page).evaluate((field, fileName) => {
    const clipboard = new DataTransfer();
    clipboard.items.add(new File([new Uint8Array([137, 80, 78, 71])], fileName, { type: "image/png" }));
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true, cancelable: true }));
  }, name);
}

/** Drops images onto a target, as a drag from the desktop does. Held once: the drop target renames itself mid-drag. */
async function dropImages(locator: Locator, names: string[]) {
  const target = await locator.elementHandle();
  if (!target) throw new Error("No drop target to drop on");
  const files = await locator.page().evaluateHandle((fileNames) => {
    const dropped = new DataTransfer();
    for (const fileName of fileNames) {
      const type = fileName.endsWith(".webp") ? "image/webp" : "image/png";
      dropped.items.add(new File([new Uint8Array([1, 2, 3])], fileName, { type }));
    }
    return dropped;
  }, names);
  for (const event of ["dragenter", "dragover", "drop"]) await target.dispatchEvent(event, { dataTransfer: files });
}

async function openPopup(page: Page) {
  await hydrated(row(page));
  await row(page).click();
  await expect(popup(page)).toBeVisible();
  await expect(note(page)).toBeFocused();
}

test.describe("Report a bug, switched on", () => {
  test.skip(!ON || !LOCAL, "needs LANE_BUG_REPORTS=1 and a local database, so the stand-in files the reports");

  test("every role has the row, and the popup sends, fails, and guards what was typed", async ({ browser }) => {
    test.setTimeout(240_000);
    const team = await createRoleWorkspace(browser, "Bug Harbour");
    try {
      for (const { page } of Object.values(team.people)) {
        await page.goto("/");
        await expect(row(page)).toBeVisible();
        await expect(row(page)).toContainText("Beta");
      }

      const { page, name, email } = team.people.member;
      await openPopup(page);
      const sent = popup(page).getByRole("region", { name: "Sent with your report" });
      for (const [label, value] of [
        ["Page", "/"],
        ["Workspace", "Bug Harbour"],
        ["Name", name],
        ["Email", email],
        ["Lane build", "local"],
      ])
        await expect(
          sent.locator("div", { has: page.locator("dt").getByText(label, { exact: true }) }).locator("dd"),
        ).toHaveText(value);
      await expect(note(page)).toHaveAccessibleDescription(
        "What you did, what you expected, and what happened instead.",
      );

      // ⌘/Ctrl+Enter sends through the stand-in: the popup closes, the toast thanks, and focus is back on the row.
      await note(page).fill("The Requests list went blank after I switched workspace.");
      await page.keyboard.press("ControlOrMeta+Enter");
      await expect(page.getByText("Report sent. Thanks for telling us.")).toBeVisible();
      await expect(popup(page)).toHaveCount(0);
      await expect(row(page)).toBeFocused();

      // The stand-in's failure keeps the text, shows the Alert, and Send report becomes Try again.
      await openPopup(page);
      await expect(note(page)).toHaveValue("");
      const failing = "Saving a view did nothing. Please make the stand-in fail.";
      await note(page).fill(failing);
      await popup(page).getByRole("button", { name: "Send report" }).click();
      await expect(popup(page).getByRole("alert")).toContainText("Couldn’t send your report.");
      await expect(popup(page).getByRole("link", { name: "uselaneapp@gmail.com" })).toHaveAttribute(
        "href",
        "mailto:uselaneapp@gmail.com",
      );
      await expect(note(page)).toHaveValue(failing);
      await expect(popup(page).getByRole("button", { name: "Try again" })).toBeVisible();

      // A stray close with text asks first; Keep editing keeps it.
      await page.keyboard.press("Escape");
      const prompt = page.getByRole("dialog", { name: DISCARD, exact: true });
      await expect(prompt).toBeVisible();
      await prompt.getByRole("button", { name: "Keep editing", exact: true }).click();
      await expect(prompt).toHaveCount(0);
      await expect(note(page)).toHaveValue(failing);

      // Cancel discards on purpose, without asking.
      await popup(page).getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(prompt).toHaveCount(0);
      await expect(popup(page)).toHaveCount(0);
      await expect(row(page)).toBeFocused();

      // An empty note says what to do and sends nothing.
      await openPopup(page);
      await popup(page).getByRole("button", { name: "Send report" }).click();
      await expect(note(page)).toHaveAccessibleDescription(/Say what went wrong before sending\./);
      await expect(note(page)).toBeFocused();
    } finally {
      await team.close();
    }
  });

  test("screenshots come by paste, drop and the file button, are refused with a reason, and upload on Send", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const team = await createRoleWorkspace(browser, "Shot Harbour", ["admin", "viewer"]);
    try {
      const { page } = team.people.viewer;
      await page.goto("/");
      await openPopup(page);
      const shots = popup(page).getByRole("list", { name: "Selected files" });
      const shot = (name: string) => shots.getByRole("listitem").filter({ hasText: name });
      await expect(popup(page).getByRole("button", { name: /Add screenshots/ })).toHaveAccessibleDescription(
        "Up to 3 images, 10 MB each. You can also paste one into the note.",
      );

      // Pasting an image into the note adds it, and the note keeps its text.
      await note(page).fill("The board froze when I dragged a card.");
      await pasteImage(page, "image.png");
      await expect(shot("image.png")).toBeVisible();
      await expect(note(page)).toHaveValue("The board froze when I dragged a card.");

      // A GIF and a 12 MB image from the file button are refused beside their names; a JPG is taken.
      await popup(page)
        .locator("input[type=file]")
        .setInputFiles([
          { name: "loop.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") },
          { name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(12 * 1024 * 1024) },
          { name: "board.jpg", mimeType: "image/jpeg", buffer: Buffer.from("jpg") },
        ]);
      await expect(shot("loop.gif")).toContainText("Only PNG, JPG or WebP images.");
      await expect(shot("huge.png")).toContainText("Larger than 10 MB.");
      await expect(shot("board.jpg")).not.toContainText("Only");
      await expect(page.getByText("loop.gif: Only PNG, JPG or WebP images.")).toBeAttached();

      // Dropping two more: the third image is taken, a fourth is refused.
      await dropImages(popup(page).getByRole("button", { name: /Add screenshots/ }), ["third.webp", "fourth.png"]);
      await expect(shot("third.webp")).not.toContainText("Only");
      await expect(shot("fourth.png")).toContainText("Only 3 images per report.");

      // A failed upload is the generic failure: the text and every image stay, and Send becomes Try again.
      const uploads: string[] = [];
      let answer = 500;
      await page.route("**/storage/v1/object/upload/sign/request-attachments/**", async (route) => {
        uploads.push(new URL(route.request().url()).pathname);
        await route.fulfill({ status: answer, body: "{}" });
      });
      await popup(page).getByRole("button", { name: "Send report" }).click();
      await expect(popup(page).getByRole("alert")).toContainText("Couldn’t send your report.");
      await expect(note(page)).toHaveValue("The board froze when I dragged a card.");
      for (const name of ["image.png", "loop.gif", "huge.png", "board.jpg", "third.webp", "fourth.png"])
        await expect(shot(name)).toBeVisible();

      // Try again uploads the three images Lane takes, under the report's own folder, then the report is sent.
      answer = 200;
      uploads.length = 0;
      await popup(page).getByRole("button", { name: "Try again" }).click();
      await expect(page.getByText("Report sent. Thanks for telling us.")).toBeVisible();
      expect(uploads.sort()).toEqual([
        expect.stringMatching(/\/request-attachments\/bug-reports\/[a-z0-9]{10}\/screenshot-1\.png$/),
        expect.stringMatching(/\/request-attachments\/bug-reports\/[a-z0-9]{10}\/screenshot-2\.jpg$/),
        expect.stringMatching(/\/request-attachments\/bug-reports\/[a-z0-9]{10}\/screenshot-3\.webp$/),
      ]);
      expect(new Set(uploads.map((path) => path.split("/").at(-2))).size).toBe(1);

      // Opened again, the popup holds nothing from the last report.
      await openPopup(page);
      await expect(shots.getByRole("listitem")).toHaveCount(0);
    } finally {
      await team.close();
    }
  });

  test("on a phone the row is at the foot of the sidebar's drawer, and opens the popup as a sheet", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const team = await createRoleWorkspace(browser, "Bug Phone", ["admin", "viewer"]);
    try {
      const { page } = team.people.viewer;
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      const expand = page.getByRole("main").getByRole("button", { name: "Expand sidebar" });
      await hydrated(expand);
      await expand.click();
      await expect(sidebar(page)).toHaveAttribute("data-peeking", "true");
      await expect(row(page)).toBeInViewport();
      // The foot sits below the scrolling list: nothing in the list is under it.
      const foot = (await row(page).boundingBox())!;
      const projects = (await sidebar(page).getByRole("group", { name: "Projects" }).boundingBox())!;
      expect(foot.y).toBeGreaterThanOrEqual(projects.y);
      await row(page).click();
      await expect(popup(page)).toBeVisible();
      await expect(note(page)).toBeFocused();
    } finally {
      await team.close();
    }
  });
});

test.describe("Report a bug, switched off", () => {
  test.skip(ON, "runs while LANE_BUG_REPORTS is off, the default");

  test("no role has the row", async ({ browser }) => {
    test.setTimeout(180_000);
    const team = await createRoleWorkspace(browser, "Quiet Harbour");
    try {
      for (const { page } of Object.values(team.people)) {
        await page.goto("/");
        await expect(sidebar(page).getByRole("heading", { name: "Quiet Harbour" })).toBeVisible();
        await expect(page.getByRole("button", { name: /Report a bug/ })).toHaveCount(0);
      }
    } finally {
      await team.close();
    }
  });
});
