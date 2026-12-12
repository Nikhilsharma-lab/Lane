/**
 * #533 (spec #523, #496): a Request's PRD as a file. It goes through the attachment upload actions (prepare, the
 * browser's upload, finalize, discard), marked as the PRD upload, with its own one-file allowance outside the
 * attachments' five files and 25 MB. Choosing a file replaces a link and an earlier file; the replaced file is
 * removed. Seam: the actions on the real test database, with the session and Storage faked.
 */
import { revalidatePath } from "next/cache";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_prd_file";
const [REQUESTER, ADMIN, MEMBER, VIEWER, GUEST] = [
  "prdf_requester",
  "prdf_admin",
  "prdf_member",
  "prdf_viewer",
  "prdf_guest",
];
const ROLES: Record<string, NonNullable<Session["role"]>> = {
  [REQUESTER]: "member",
  [ADMIN]: "admin",
  [MEMBER]: "member",
  [VIEWER]: "viewer",
  [GUEST]: "guest",
};
const MB = 1024 * 1024;
const LINK = "https://docs.example.test/prd";
const LOCKED = "The PRD or brief can only change while the Request is Open.";

const session = vi.hoisted((): Session => ({ userId: "", orgId: "", role: "member" }));
const storage = vi.hoisted(() => ({
  objects: new Map<string, { size: number; contentType: string }>(),
  uploads: new Map<string, string>(),
  removed: [] as string[],
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        createSignedUploadUrl: async (path: string) => {
          const token = `e30.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 7200 })).toString("base64url")}.signature`;
          const signedUrl = `https://storage.invalid/upload/${path}?token=${token}`;
          storage.uploads.set(signedUrl, path);
          return { data: { signedUrl }, error: null };
        },
        createSignedUrl: async (path: string, _expires: number, options: { download: string }) => ({
          data: { signedUrl: `https://storage.invalid/download/${path}?name=${options.download}` },
          error: null,
        }),
        info: async (path: string) => ({ data: storage.objects.get(path) ?? null, error: null }),
        upload: async (path: string, body: Blob, options: { contentType: string }) => {
          storage.objects.set(path, { size: body.size, contentType: options.contentType });
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const path of paths) storage.objects.delete(path);
          storage.removed.push(...paths);
          return { data: [], error: null };
        },
      }),
    },
  }),
}));

requireTestDatabase(process.env.DATABASE_URL);
const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {} });

beforeAll(async () => {
  await sql`insert into organizations(id,name,slug) values (${ORG},'PRD files','prd-files')`;
  await addMembers(ORG, ROLES);
});
beforeEach(() => {
  storage.objects.clear();
  storage.uploads.clear();
  storage.removed.length = 0;
  vi.mocked(revalidatePath).mockClear();
  as(REQUESTER);
});
afterAll(async () => {
  await sql`delete from organizations where id = ${ORG}`;
  await sql`delete from profiles where id in ${sql(Object.keys(ROLES))}`;
  await sql.end();
});

function as(userId: string) {
  session.userId = userId;
  session.orgId = ORG;
  session.role = ROLES[userId];
}
async function request(createdBy = REQUESTER) {
  const [row] = await sql`insert into requests(org_id,title,description,created_by,guest_submission)
    values (${ORG},'Invoices are hard to find','Customers can’t find their invoices.',${createdBy},${createdBy === GUEST})
    returning id`;
  return row.id as string;
}
const actions = () => import("../../intake/attachment-actions");
const context = { orgId: ORG };
type FileChoice = { name?: string; type?: string; size?: number; prd?: boolean };

/** What the browser does: prepare, store the bytes at the signed URL, finalize. */
async function upload(
  requestId: string,
  { name = "prd.pdf", type = "application/pdf", size = MB, prd = true }: FileChoice = {},
) {
  const { prepareAttachmentUpload, finalizeAttachmentUpload } = await actions();
  const prepared = await prepareAttachmentUpload(
    { requestId, fileName: name, mimeType: type, sizeBytes: size, prd },
    context,
  );
  if (!prepared.success) return prepared;
  storage.objects.set(storage.uploads.get(prepared.signedUrl)!, { size, contentType: type });
  const finalized = await finalizeAttachmentUpload({ requestId, attachmentId: prepared.attachmentId }, context);
  return finalized.success ? { success: true as const, attachmentId: prepared.attachmentId } : finalized;
}
const prdOf = async (id: string) =>
  (await sql`select prd_url, prd_attachment_id from requests where id = ${id}`)[0] as {
    prd_url: string | null;
    prd_attachment_id: string | null;
  };
const filesOf = async (id: string) =>
  await sql`select id, storage_path, file_name from request_attachments where request_id = ${id} order by created_at`;

describe("A PRD file", () => {
  it("uploads through prepare and finalize into the private bucket, marked as the PRD", async () => {
    const id = await request();
    const uploaded = await upload(id);
    if (!uploaded.success) throw new Error(JSON.stringify(uploaded));
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: uploaded.attachmentId });
    const [file] = await filesOf(id);
    expect(file).toMatchObject({ id: uploaded.attachmentId, file_name: "prd.pdf" });
    expect(file.storage_path).toBe(`${ORG}/${id}/prd/${uploaded.attachmentId}`);
  });

  it("clears the list's Needs a PRD or brief once it lands, and reloads the list and the Request page", async () => {
    // Creating with a PRD file saves first, then uploads; the composer doesn't refresh after, so finalize must.
    const goal = {
      kind: "metric",
      metric: "Signup completion",
      baseline: null,
      target: 70,
      unit: "%",
      source: "Signup funnel",
      reviewAfterDays: 30,
    };
    const id = await request();
    await sql`update requests set expected_impact = ${sql.json(goal)} where id = ${id}`;
    const { loadRequestList } = await import("@/lib/data/requests");
    const needsPrd = async () =>
      (await loadRequestList({ userId: REQUESTER, orgId: ORG, role: "member" })).rows.find((row) => row.id === id)
        ?.needsPrd;
    expect(await needsPrd()).toBe(true);

    expect(await upload(id)).toMatchObject({ success: true });
    expect(await needsPrd()).toBe(false);
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith(`/requests/${id}`);
  });

  it("has its own allowance: five attachments totalling 25 MB still take one, and it takes no attachment's place", async () => {
    const id = await request();
    for (const size of [5, 5, 5, 5, 5])
      expect(await upload(id, { name: "notes.txt", type: "text/plain", size: size * MB, prd: false })).toMatchObject({
        success: true,
      });
    expect(await upload(id, { name: "more.txt", type: "text/plain", size: 1, prd: false })).toMatchObject({
      success: false,
      error: { code: "limit_reached" },
    });
    expect(await upload(id, { size: 10 * MB })).toMatchObject({ success: true });

    const other = await request();
    expect(await upload(other, { size: 10 * MB })).toMatchObject({ success: true });
    for (let file = 0; file < 5; file++)
      expect(await upload(other, { name: "notes.txt", type: "text/plain", size: 5 * MB, prd: false })).toMatchObject({
        success: true,
      });
  });

  it("refuses a second PRD file while one is uploading, a file over 10 MB, and a type attachments don't allow", async () => {
    const id = await request();
    const { prepareAttachmentUpload, discardAttachmentUpload } = await actions();
    const file = { requestId: id, fileName: "prd.pdf", mimeType: "application/pdf", sizeBytes: MB, prd: true };
    const first = await prepareAttachmentUpload(file, context);
    if (!first.success) throw new Error("Not prepared");
    expect(await prepareAttachmentUpload(file, context)).toEqual({
      success: false,
      error: {
        code: "limit_reached",
        message: "Another PRD or brief file is still uploading. Try again once it has finished.",
      },
    });
    // Cancelling the first lets the person choose again.
    await discardAttachmentUpload({ requestId: id, attachmentId: first.attachmentId }, context);
    expect(await prepareAttachmentUpload(file, context)).toMatchObject({ success: true });

    expect(await prepareAttachmentUpload({ ...file, sizeBytes: 10 * MB + 1 }, context)).toMatchObject({
      success: false,
      error: { code: "validation", message: "Each file must be no larger than 10 MB." },
    });
    expect(
      await prepareAttachmentUpload({ ...file, fileName: "prd.zip", mimeType: "application/zip" }, context),
    ).toMatchObject({ success: false, error: { code: "validation" } });
  });

  it("lets five cancelled uploads hold the PRD's place until their links expire, then says so", async () => {
    const id = await request();
    const { prepareAttachmentUpload, discardAttachmentUpload } = await actions();
    const file = { requestId: id, fileName: "prd.pdf", mimeType: "application/pdf", sizeBytes: MB, prd: true };
    for (let cancelled = 0; cancelled < 5; cancelled++) {
      const prepared = await prepareAttachmentUpload(file, context);
      if (!prepared.success) throw new Error(JSON.stringify(prepared));
      await discardAttachmentUpload({ requestId: id, attachmentId: prepared.attachmentId }, context);
    }
    expect(await prepareAttachmentUpload(file, context)).toEqual({
      success: false,
      error: {
        code: "limit_reached",
        message: "A recently cancelled upload may hold the PRD or brief’s place for up to 2 hours. Try again later.",
      },
    });
  });
});

describe("The Request page", () => {
  it("leaves the PRD's file out of Files, names it in the PRD, and downloads it through the signed path", async () => {
    const id = await request();
    await upload(id, { name: "notes.txt", type: "text/plain", size: 10, prd: false });
    const file = await upload(id, { name: "Invoices PRD.pdf", size: 2 * MB });
    if (!file.success) throw new Error("Not uploaded");
    as(MEMBER);
    const { loadRequestDetail } = await import("@/lib/data/requests");
    const loaded = await loadRequestDetail({ userId: MEMBER, orgId: ORG, role: "member" }, id);
    expect(loaded?.attachments.map((attachment) => attachment.fileName)).toEqual(["notes.txt"]);
    expect(loaded?.request.prdFile).toEqual({ id: file.attachmentId, fileName: "Invoices PRD.pdf", sizeBytes: 2 * MB });

    const { getAttachmentDownloadUrl } = await import("./actions");
    expect(await getAttachmentDownloadUrl(file.attachmentId, context)).toEqual({
      success: true,
      url: `https://storage.invalid/download/${ORG}/${id}/prd/${file.attachmentId}?name=Invoices PRD.pdf`,
    });
  });
});

describe("Who may add a PRD file, and when", () => {
  it("lets the Requester and an Admin; refuses another Member and a Viewer", async () => {
    const id = await request();
    expect(await upload(id)).toMatchObject({ success: true });
    as(ADMIN);
    expect(await upload(id)).toMatchObject({ success: true });
    as(MEMBER);
    expect(await upload(id)).toEqual({
      success: false,
      error: { code: "request_unavailable", message: "Request unavailable." },
    });
    as(VIEWER);
    expect(await upload(id)).toMatchObject({ success: false, error: { message: expect.stringContaining("Viewer") } });
    expect(await filesOf(id)).toHaveLength(1);
  });

  it("lets a Guest add one to their own until it is taken on, then the Member who took it on", async () => {
    const id = await request(GUEST);
    as(GUEST);
    expect(await upload(id)).toMatchObject({ success: true });
    // One prepared before take-on doesn't land after it.
    const { prepareAttachmentUpload, finalizeAttachmentUpload } = await actions();
    const late = await prepareAttachmentUpload(
      { requestId: id, fileName: "late.pdf", mimeType: "application/pdf", sizeBytes: MB, prd: true },
      context,
    );
    if (!late.success) throw new Error("Not prepared");
    storage.objects.set(storage.uploads.get(late.signedUrl)!, { size: MB, contentType: "application/pdf" });
    await sql`update requests set taken_on_by = ${MEMBER}, taken_on_at = now() where id = ${id}`;
    expect(await finalizeAttachmentUpload({ requestId: id, attachmentId: late.attachmentId }, context)).toMatchObject({
      success: false,
      error: { message: "Request unavailable." },
    });
    expect(await upload(id)).toMatchObject({ success: false, error: { message: "Request unavailable." } });
    as(MEMBER);
    const taker = await upload(id, { name: "taker.pdf" });
    if (!taker.success) throw new Error("Not uploaded");
    expect((await prdOf(id)).prd_attachment_id).toBe(taker.attachmentId);
  });

  it("refuses everyone after pickup, an upload that lands after it included", async () => {
    const id = await request();
    const file = await upload(id);
    if (!file.success) throw new Error("Not uploaded");
    const { prepareAttachmentUpload, finalizeAttachmentUpload } = await actions();
    const late = await prepareAttachmentUpload(
      { requestId: id, fileName: "late.pdf", mimeType: "application/pdf", sizeBytes: MB, prd: true },
      context,
    );
    if (!late.success) throw new Error("Not prepared");
    storage.objects.set(storage.uploads.get(late.signedUrl)!, { size: MB, contentType: "application/pdf" });
    await sql`update requests set status = 'in_progress' where id = ${id}`;

    expect(await finalizeAttachmentUpload({ requestId: id, attachmentId: late.attachmentId }, context)).toEqual({
      success: false,
      error: { code: "request_unavailable", message: LOCKED },
    });
    for (const person of [REQUESTER, ADMIN]) {
      as(person);
      expect(await upload(id)).toEqual({ success: false, error: { code: "request_unavailable", message: LOCKED } });
      expect(await (await import("./prd-actions")).setRequestPrdLink(id, "", context)).toEqual({ error: LOCKED });
    }
    expect((await prdOf(id)).prd_attachment_id).toBe(file.attachmentId);
    const [late_row] =
      await sql`select uploaded_at, discarded_at from request_attachments where id = ${late.attachmentId}`;
    expect(late_row).toMatchObject({ uploaded_at: null, discarded_at: expect.any(Date) });
  });
});

describe("Edit Request", () => {
  /** Saves Edit Request from the values it opens with, with `changes` on top. */
  async function edit(id: string, changes: Record<string, unknown>) {
    const { loadRequestDetail } = await import("@/lib/data/requests");
    const { requestEditSnapshot, requestEditValues } = await import("@/lib/request-edit");
    const loaded = await loadRequestDetail({ userId: session.userId, orgId: ORG, role: session.role! }, id);
    const request = loaded!.request as never;
    const { saveRequestEdits } = await import("./edit-actions");
    return saveRequestEdits(
      id,
      { snapshot: requestEditSnapshot(request), changes: { ...requestEditValues(request), ...changes } },
      context,
    );
  }
  async function withFile() {
    const id = await request();
    const file = await upload(id);
    if (!file.success) throw new Error("Not uploaded");
    return { id, attachmentId: file.attachmentId };
  }

  it("refuses a file and a link together", async () => {
    const { id, attachmentId } = await withFile();
    expect(await edit(id, { prdUrl: LINK, prdFile: true })).toEqual({
      error: "The PRD or brief is a file or a link, not both.",
    });
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: attachmentId });
  });

  it("keeps the saved file through an unrelated edit", async () => {
    const { id, attachmentId } = await withFile();
    expect(await edit(id, { title: "Invoices are hidden in settings" })).toEqual({ success: true });
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: attachmentId });
    expect(storage.removed).toEqual([]);
  });

  it("removes the saved file, or replaces it with a link", async () => {
    const removed = await withFile();
    expect(await edit(removed.id, { prdFile: false })).toEqual({ success: true });
    expect(await prdOf(removed.id)).toEqual({ prd_url: null, prd_attachment_id: null });
    expect(await filesOf(removed.id)).toHaveLength(0);

    const replaced = await withFile();
    expect(await edit(replaced.id, { prdFile: false, prdUrl: LINK })).toEqual({ success: true });
    expect(await prdOf(replaced.id)).toEqual({ prd_url: LINK, prd_attachment_id: null });
    expect(storage.removed).toEqual([
      `${ORG}/${removed.id}/prd/${removed.attachmentId}`,
      `${ORG}/${replaced.id}/prd/${replaced.attachmentId}`,
    ]);
  });
});

describe("Replacing a PRD", () => {
  const setLink = async (id: string, link: string) =>
    (await import("./prd-actions")).setRequestPrdLink(id, link, context);

  it("a new file replaces the earlier one, which is removed from the Request and from Storage", async () => {
    const id = await request();
    const first = await upload(id, { name: "first.pdf" });
    const second = await upload(id, { name: "second.pdf" });
    if (!first.success || !second.success) throw new Error("Not uploaded");
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: second.attachmentId });
    expect((await filesOf(id)).map((file) => file.file_name)).toEqual(["second.pdf"]);
    expect(storage.removed).toEqual([`${ORG}/${id}/prd/${first.attachmentId}`]);
  });

  it("a file replaces a link, and a link replaces a file", async () => {
    const id = await request();
    expect(await setLink(id, LINK)).toEqual({ success: true });
    const file = await upload(id);
    if (!file.success) throw new Error("Not uploaded");
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: file.attachmentId });

    expect(await setLink(id, LINK)).toEqual({ success: true });
    expect(await prdOf(id)).toEqual({ prd_url: LINK, prd_attachment_id: null });
    expect(await filesOf(id)).toHaveLength(0);
    expect(storage.removed).toEqual([`${ORG}/${id}/prd/${file.attachmentId}`]);
  });

  it("removing the PRD removes its file", async () => {
    const id = await request();
    const file = await upload(id);
    if (!file.success) throw new Error("Not uploaded");
    expect(await setLink(id, "")).toEqual({ success: true });
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: null });
    expect(await filesOf(id)).toHaveLength(0);
    expect(storage.objects.size).toBe(0);
  });
});
