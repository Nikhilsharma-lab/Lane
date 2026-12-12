import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "./helpers/test";

import { withE2EDatabase } from "./helpers/database";
import { createRoleWorkspace } from "./helpers/role-workspace";

// #535 (#515): a Follow-up's Requester copies its parent's PRD with one click, "Use the PRD from ‹parent title›", on
// its Request page and in Edit Request; the page then reads "Same as ‹parent title›’s PRD", linking to the parent, and
// stops once the PRD is a different document. Copying a file writes to Lane Staging's storage, which a local run
// doesn't touch, so this copies links; a matching file is seeded for the label. The file copy itself is covered by
// src/app/(app)/requests/[id]/prd-reuse-actions.test.ts.

const PARENT = "Checkout asks for the card again";
const LINK = "https://docs.google.com/document/d/checkout-prd";
const OTHER = "https://docs.google.com/document/d/mobile-checkout-prd";
const SAME = `Same as ${PARENT}’s PRD`;
const GOAL = {
  kind: "measurement",
  version: 4,
  primary: { key: "conversion", name: "", unit: "percent", current: 62, target: 80, noBaseline: false, check: "" },
  measurement: {
    audience: "all",
    audienceName: "",
    platform: "all",
    platformName: "",
    windowDays: 30,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [],
};

/** The Admin's parent, picked up with its PRD fixed, and a Member's Follow-up of it. */
async function seed(orgId: string, adminId: string, memberId: string, prd: { link?: string; file?: string }) {
  return withE2EDatabase(async (sql) => {
    const description = "Returning customers give up when checkout asks for their card again.";
    const [parent] = await sql<{ id: string }[]>`insert into requests ${sql({
      org_id: orgId,
      title: PARENT,
      description,
      created_by: adminId,
      expected_impact: sql.json(GOAL),
      prd_url: prd.link ?? null,
    })} returning id`;
    const [followUp] = await sql<{ id: string }[]>`insert into requests ${sql({
      org_id: orgId,
      title: "Mobile checkout asks for the card again",
      description,
      created_by: memberId,
      expected_impact: sql.json(GOAL),
      follow_up_of: parent.id,
    })} returning id`;
    for (const [requestId, uploadedBy] of prd.file
      ? [
          [parent.id, adminId],
          [followUp.id, memberId],
        ]
      : []) {
      const fileId = randomUUID();
      await sql`insert into request_attachments ${sql({
        id: fileId,
        org_id: orgId,
        request_id: requestId,
        uploaded_by: uploadedBy,
        storage_path: `${orgId}/${requestId}/prd/${fileId}`,
        file_name: prd.file,
        mime_type: "application/pdf",
        size_bytes: 2048,
        uploaded_at: new Date(),
      })}`;
      await sql`update requests set prd_attachment_id = ${fileId} where id = ${requestId}`;
    }
    await sql`update requests set status = 'in_progress' where id = ${parent.id}`;
    return { parentId: parent.id, followUpId: followUp.id };
  });
}

const section = (page: Page) => page.getByRole("region", { name: "PRD or brief", exact: true });
const offer = (page: Page) => page.getByRole("button", { name: `Use the PRD from ${PARENT}`, exact: true });

test("#535: a Follow-up uses its parent's PRD, and the Request page says Same as", async ({ browser }) => {
  test.setTimeout(300_000);
  const workspace = await createRoleWorkspace(browser, "PRD reuse", ["admin", "member"]);
  try {
    const { admin, member } = workspace.people;
    const page = member.page;

    await test.step("on the Request page, one click copies the parent's link and labels it", async () => {
      const { parentId, followUpId } = await seed(workspace.orgId, admin.id, member.id, { link: LINK });
      await page.goto(`/requests/${followUpId}`);
      await expect(section(page)).toContainText("Needed before this can be picked up.");
      await section(page)
        .getByRole("button", { name: `Use the PRD from ${PARENT}`, exact: true })
        .click();
      await expect(section(page).getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK);
      await expect(section(page)).toContainText(SAME);
      await expect(section(page).getByRole("link", { name: PARENT, exact: true })).toHaveAttribute(
        "href",
        `/requests/${parentId}`,
      );
      await expect(offer(page)).toHaveCount(0);

      await section(page).getByRole("button", { name: "Change PRD or brief", exact: true }).click();
      const popover = page.getByRole("dialog", { name: "PRD or brief link" });
      await popover.getByRole("textbox", { name: "PRD or brief link" }).fill(OTHER);
      await popover.getByRole("button", { name: "Save link", exact: true }).click();
      await expect(section(page).getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", OTHER);
      await expect(section(page)).not.toContainText("Same as");
    });

    await test.step("in Edit Request, the parent's PRD is chosen and copied when the edit saves", async () => {
      const { followUpId } = await seed(workspace.orgId, admin.id, member.id, { link: LINK });
      await page.goto(`/requests/${followUpId}`);
      await page.locator('[data-slot="page-strip"]').getByRole("button", { name: "Edit Request", exact: true }).click();
      const editor = page.getByRole("dialog", { name: "Edit Request" });
      const field = editor.getByRole("group", { name: "PRD or brief", exact: true });
      await field.getByRole("button", { name: `Use the PRD from ${PARENT}`, exact: true }).click();
      await expect(field.getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK);
      await expect(field.getByRole("button", { name: `Use the PRD from ${PARENT}`, exact: true })).toHaveCount(0);
      await editor.getByRole("button", { name: "Save changes", exact: true }).click();
      await expect(editor).toBeHidden();
      await expect(section(page).getByRole("link", { name: /docs\.google\.com/ })).toHaveAttribute("href", LINK, {
        timeout: 20_000,
      });
      await expect(section(page)).toContainText(SAME);
    });

    await test.step("a file with the parent's name and size reads Same as, for the Admin too", async () => {
      const { followUpId } = await seed(workspace.orgId, admin.id, member.id, { file: "Checkout PRD.pdf" });
      await admin.page.goto(`/requests/${followUpId}`);
      await expect(section(admin.page)).toContainText("Checkout PRD.pdf");
      await expect(section(admin.page)).toContainText(SAME);
      await expect(offer(admin.page)).toHaveCount(0);
    });
  } finally {
    await workspace.close();
  }
});
