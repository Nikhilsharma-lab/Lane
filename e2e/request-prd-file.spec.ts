import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace, seedRoleRequest } from "./helpers/role-workspace";

// #533 (#496): the PRD is one file or one link. Under the Goal cards, the PRD's own button takes a file in place of a
// link; the file uploads as the PRD after saving, with the attachments. The Request page names a PRD file, which
// downloads through the attachments' signed path. Storing a file needs Lane Staging's storage, which a local run
// doesn't touch, so the Request page step seeds the uploaded PRD file's row as finalize leaves it; the upload itself
// is covered by src/app/(app)/requests/[id]/prd-file-actions.test.ts.

const LINK = "https://docs.google.com/document/d/invoices-prd";
const PDF = { name: "Invoices PRD.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 invoices") };

test("#533: a PRD file is added under the Goal cards in place of a link, and shows on the Request page", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const workspace = await createRoleWorkspace(browser, "PRD file", ["admin"]);
  try {
    const { admin } = workspace.people;
    const page = admin.page;

    await test.step("under the Goal cards, a file replaces the link and can be removed", async () => {
      await page.goto("/");
      await expect(page.locator('[data-composer-ready="true"]')).toBeAttached({ timeout: 60_000 });
      await page.keyboard.press("c");
      const composer = page.getByRole("dialog", { name: "New Request" });
      await composer
        .getByRole("radiogroup", { name: "Goal", exact: true })
        .getByRole("radio", { name: "Metric" })
        .click();
      const field = composer.getByRole("group", { name: "PRD or brief", exact: true });
      const button = field.getByRole("button", { name: "Add PRD or brief", exact: true });

      await button.click();
      const popover = page.getByRole("dialog", { name: "PRD or brief link" });
      await popover.getByRole("textbox", { name: "PRD or brief link" }).fill(LINK);
      await popover.getByRole("button", { name: "Save link", exact: true }).click();
      await expect(field.getByRole("link", { name: /docs\.google\.com/ })).toBeVisible();

      await button.click();
      const chooser = page.waitForEvent("filechooser");
      await popover.getByRole("button", { name: "Choose file", exact: true }).click();
      await (await chooser).setFiles(PDF);
      await expect(popover).toBeHidden();
      await expect(field).toContainText(PDF.name);
      await expect(field.getByRole("link", { name: /docs\.google\.com/ })).toHaveCount(0);
      // Its own allowance: the PRD file isn't listed with the attachments.
      await expect(composer.getByText("Up to 5 files, 10 MB each and 25 MB together.", { exact: false })).toHaveCount(
        0,
      );

      await button.click();
      await popover.getByRole("button", { name: "Remove file", exact: true }).click();
      await expect(field).not.toContainText(PDF.name);
      await page.keyboard.press("Escape");
    });

    await test.step("the Request page names the PRD file, with its download", async () => {
      const id = await seedRoleRequest(workspace.orgId, admin, "Checkout asks for the card again");
      await withE2EDatabase(async (sql) => {
        const fileId = randomUUID();
        await sql`insert into request_attachments ${sql({
          id: fileId,
          org_id: workspace.orgId,
          request_id: id,
          uploaded_by: admin.id,
          storage_path: `${workspace.orgId}/${id}/prd/${fileId}`,
          file_name: PDF.name,
          mime_type: PDF.mimeType,
          size_bytes: PDF.buffer.length,
          uploaded_at: new Date(),
        })}`;
        await sql`update requests set prd_attachment_id = ${fileId} where id = ${id}`;
      });
      await page.goto(`/requests/${id}`);
      const section = page.getByRole("region", { name: "PRD or brief", exact: true });
      await expect(section).toContainText(PDF.name);
      await expect(section.getByRole("button", { name: `Download ${PDF.name}`, exact: true })).toBeVisible();
      await expect(section).not.toContainText("Needed before this can be picked up.");
      await expect(page.getByRole("region", { name: "Files" })).toHaveCount(0);
    });
  } finally {
    await workspace.close();
  }
});
