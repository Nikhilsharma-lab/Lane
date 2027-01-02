/**
 * #535 (spec #523, decided on #515): a Follow-up Request's Requester, or an Admin, copies its immediate parent's PRD
 * with one click. A link copies the URL; a file is copied in Storage into a new attachment row on the Follow-up. It
 * is offered only while the Follow-up is Open with no PRD and the parent has one. Creating a Follow-up copies nothing.
 * Seam: the actions on the real test database, with the session and Storage faked.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_prd_reuse";
const [PARENT_OWNER, FOLLOWER, ADMIN, MEMBER, VIEWER] = [
  "prdr_parent_owner",
  "prdr_follower",
  "prdr_admin",
  "prdr_member",
  "prdr_viewer",
];
const ROLES: Record<string, NonNullable<Session["role"]>> = {
  [PARENT_OWNER]: "member",
  [FOLLOWER]: "member",
  [ADMIN]: "admin",
  [MEMBER]: "member",
  [VIEWER]: "viewer",
};
const LINK = "https://docs.example.test/checkout-prd";
const LOCKED = "The PRD or brief can only change while the Request is Open.";

const session = vi.hoisted((): Session => ({ userId: "", orgId: "", role: "member" }));
const storage = vi.hoisted(() => ({ objects: new Map<string, { size: number }>(), failCopy: false }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        copy: async (from: string, to: string) => {
          const object = storage.objects.get(from);
          if (storage.failCopy || !object) return { data: null, error: new Error("Object not found") };
          storage.objects.set(to, { ...object });
          return { data: { path: to }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const path of paths) storage.objects.delete(path);
          return { data: [], error: null };
        },
      }),
    },
  }),
}));

requireTestDatabase(process.env.DATABASE_URL);
const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {} });

beforeAll(async () => {
  await sql`insert into organizations(id,name,slug) values (${ORG},'PRD reuse','prd-reuse')`;
  await addMembers(ORG, ROLES);
});
beforeEach(() => {
  storage.objects.clear();
  storage.failCopy = false;
  as(FOLLOWER);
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
const context = { orgId: ORG };
const actions = () => import("./prd-reuse-actions");

/** A parent past Open (its PRD fixed), filed by PARENT_OWNER, with a PRD link, a PRD file or none. */
async function parent(prd: { link?: string; file?: { name: string; size: number } } = { link: LINK }) {
  const [row] = await sql`insert into requests(org_id,title,description,created_by,prd_url)
    values (${ORG},'Checkout problem','Shoppers can’t pay.',${PARENT_OWNER},${prd.link ?? null}) returning id`;
  if (prd.file) {
    const fileId = randomUUID();
    const path = `${ORG}/${row.id}/prd/${fileId}`;
    await sql`insert into request_attachments(id,org_id,request_id,uploaded_by,storage_path,file_name,mime_type,size_bytes,uploaded_at)
      values (${fileId},${ORG},${row.id},${PARENT_OWNER},${path},${prd.file.name},'application/pdf',${prd.file.size},now())`;
    await sql`update requests set prd_attachment_id = ${fileId} where id = ${row.id}`;
    storage.objects.set(path, { size: prd.file.size });
  }
  await sql`update requests set status = 'done' where id = ${row.id}`;
  return row.id as string;
}
/** A Follow-up of `parentId`, filed by FOLLOWER. */
async function followUp(parentId: string | null, { status = "open", prdUrl = null as string | null } = {}) {
  const [row] = await sql`insert into requests(org_id,title,description,created_by,follow_up_of,status,prd_url)
    values (${ORG},'Mobile checkout','Same fix on mobile.',${FOLLOWER},${parentId},${status},${prdUrl}) returning id`;
  return row.id as string;
}
const prdOf = async (id: string) =>
  (await sql`select prd_url, prd_attachment_id from requests where id = ${id}`)[0] as {
    prd_url: string | null;
    prd_attachment_id: string | null;
  };
const filesOf = async (id: string) =>
  await sql`select id, storage_path, file_name, mime_type, size_bytes, uploaded_by, uploaded_at
    from request_attachments where request_id = ${id}`;

describe("Creating a Follow-up", () => {
  // A released Request can't be deleted (its release history is immutable), so this workspace and its people stay
  // until the next test reset, as in release-actions.test.ts.
  const RELEASED_ORG = "org_prd_reuse_released";
  const [OWNER, NEXT] = ["prdr_released_owner", "prdr_released_next"];
  it("copies no PRD, link or file", async () => {
    await sql`insert into organizations(id,name,slug) values (${RELEASED_ORG},'PRD reuse released','prd-reuse-released')`;
    await addMembers(RELEASED_ORG, { [OWNER]: "member", [NEXT]: "member" });
    const actAs = (userId: string) => Object.assign(session, { userId, orgId: RELEASED_ORG, role: "member" });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-24T00:00:00Z"));
    try {
      const impact = {
        kind: "measurement",
        version: 2,
        primary: {
          key: "conversion",
          name: "",
          unit: "percent",
          current: 50,
          target: 80,
          noBaseline: false,
          check: "",
        },
        measurement: { audience: "all", platform: "all", windowDays: 7, exactDates: false, startDate: "", endDate: "" },
        guardrails: [],
      };
      const [row] =
        await sql`insert into requests(org_id,title,description,created_by,status,expected_impact,prd_url,created_at)
        values (${RELEASED_ORG},'Checkout problem','Shoppers can’t pay.',${OWNER},'done',${sql.json(impact)},${LINK},'2026-10-01T00:00:00Z')
        returning id`;
      const change = (revision: number) => ({
        orgId: RELEASED_ORG,
        requestId: row.id as string,
        expectedRevision: revision,
        operationId: randomUUID(),
      });
      actAs(OWNER);
      const released = await (await import("./release-actions")).changeRequestRelease(change(0), {
        kind: "release",
        exposureDate: "2026-10-21",
        evidence: "Full rollout in release log",
        audienceConfirmed: true,
        valueBeforeRelease: { value: 50, unit: "%" },
      });
      expect(released).toHaveProperty("success", true);
      actAs(NEXT);
      const created = await (await import("./outcome-actions")).createFollowUpRequest(change(1), {
        reason: "Mobile checkout needs the same fix",
      });
      if (!("followUpId" in created)) throw new Error(JSON.stringify(created));
      expect(await prdOf(created.followUpId)).toEqual({ prd_url: null, prd_attachment_id: null });
      expect(await filesOf(created.followUpId)).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Use the PRD from the parent", () => {
  it("copies a link: the Follow-up's Requester may, though they didn't file the parent", async () => {
    const id = await followUp(await parent());
    expect(await (await actions()).copyParentPrd(id, context)).toEqual({ success: true });
    expect(await prdOf(id)).toEqual({ prd_url: LINK, prd_attachment_id: null });
  });

  it("copies a file into a new attachment row on the Follow-up, with its own stored object", async () => {
    const parentId = await parent({ file: { name: "checkout-prd.pdf", size: 2048 } });
    const id = await followUp(parentId);
    as(ADMIN);
    expect(await (await actions()).copyParentPrd(id, context)).toEqual({ success: true });
    const [file] = await filesOf(id);
    expect(file).toMatchObject({
      file_name: "checkout-prd.pdf",
      mime_type: "application/pdf",
      size_bytes: 2048,
      uploaded_by: ADMIN,
      storage_path: `${ORG}/${id}/prd/${file.id}`,
    });
    expect(file.uploaded_at).not.toBeNull();
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: file.id });
    const [parentFile] = await filesOf(parentId);
    expect(file.id).not.toBe(parentFile.id);
    expect(storage.objects.has(file.storage_path)).toBe(true);
    expect(storage.objects.has(parentFile.storage_path)).toBe(true);
  });

  it("then follows the normal PRD rules: the copy can be replaced while Open", async () => {
    const id = await followUp(await parent({ file: { name: "checkout-prd.pdf", size: 2048 } }));
    expect(await (await actions()).copyParentPrd(id, context)).toEqual({ success: true });
    const [copy] = await filesOf(id);
    const { setRequestPrdLink } = await import("./prd-actions");
    expect(await setRequestPrdLink(id, "https://docs.example.test/mobile", context)).toEqual({ success: true });
    expect(await prdOf(id)).toEqual({ prd_url: "https://docs.example.test/mobile", prd_attachment_id: null });
    expect(storage.objects.has(copy.storage_path)).toBe(false);
  });

  it("refuses everyone but the Follow-up's Requester and an Admin, with identity from the session", async () => {
    const id = await followUp(await parent());
    const { copyParentPrd } = await actions();
    for (const user of [PARENT_OWNER, MEMBER]) {
      as(user);
      expect(await copyParentPrd(id, context)).toEqual({ error: "Request unavailable." });
    }
    as(VIEWER);
    expect(await copyParentPrd(id, context)).toHaveProperty("error");
    session.userId = "";
    expect(await copyParentPrd(id, context)).toHaveProperty("error");
    as(FOLLOWER);
    expect(await copyParentPrd(id, { orgId: "org_test_b" })).toHaveProperty("error");
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: null });
  });

  it("refuses when the Follow-up isn't Open, already has a PRD, or its parent has none", async () => {
    const { copyParentPrd } = await actions();
    const pickedUp = await followUp(await parent(), { status: "in_progress" });
    expect(await copyParentPrd(pickedUp, context)).toEqual({ error: LOCKED });
    expect(await prdOf(pickedUp)).toEqual({ prd_url: null, prd_attachment_id: null });

    const own = "https://docs.example.test/own";
    const withPrd = await followUp(await parent(), { prdUrl: own });
    expect(await copyParentPrd(withPrd, context)).toEqual({ error: "This Request already has a PRD or brief." });
    expect(await prdOf(withPrd)).toEqual({ prd_url: own, prd_attachment_id: null });

    const none = "The Request this follows up has no PRD or brief to use.";
    const parentWithout = await followUp(await parent({}));
    expect(await copyParentPrd(parentWithout, context)).toEqual({ error: none });
    const notAFollowUp = await followUp(null);
    expect(await copyParentPrd(notAFollowUp, context)).toEqual({ error: none });
  });

  it("leaves nothing behind when Storage can't copy the file", async () => {
    const id = await followUp(await parent({ file: { name: "checkout-prd.pdf", size: 2048 } }));
    storage.failCopy = true;
    expect(await (await actions()).copyParentPrd(id, context)).toEqual({
      error: "Couldn’t copy the PRD or brief. Try again.",
    });
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: null });
    expect(await filesOf(id)).toHaveLength(0);
  });

  it("counts against the Follow-up's own PRD allowance: refused while a PRD upload is in progress", async () => {
    const id = await followUp(await parent({ file: { name: "checkout-prd.pdf", size: 2048 } }));
    const pending = randomUUID();
    await sql`insert into request_attachments(id,org_id,request_id,uploaded_by,storage_path,file_name,mime_type,size_bytes,upload_expires_at)
      values (${pending},${ORG},${id},${FOLLOWER},${`${ORG}/${id}/prd/${pending}`},'draft.pdf','application/pdf',10,now() + interval '1 hour')`;
    expect(await (await actions()).copyParentPrd(id, context)).toEqual({
      error: "Another PRD or brief file is still uploading. Try again once it has finished.",
    });
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: null });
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
    const values = { snapshot: requestEditSnapshot(request), changes: { ...requestEditValues(request), ...changes } };
    return saveRequestEdits(id, values, context);
  }
  const titleOf = async (id: string) => (await sql`select title from requests where id = ${id}`)[0].title;

  it("copies the parent's link or file when the edit saves, with the rest of the edit", async () => {
    const linked = await followUp(await parent());
    expect(await edit(linked, { prdFromParent: true, title: "Mobile checkout fails" })).toEqual({ success: true });
    expect(await prdOf(linked)).toEqual({ prd_url: LINK, prd_attachment_id: null });
    expect(await titleOf(linked)).toBe("Mobile checkout fails");

    as(ADMIN);
    const filed = await followUp(await parent({ file: { name: "checkout-prd.pdf", size: 2048 } }));
    expect(await edit(filed, { prdFromParent: true })).toEqual({ success: true });
    const [copy] = await filesOf(filed);
    expect(copy).toMatchObject({ file_name: "checkout-prd.pdf", size_bytes: 2048, uploaded_by: ADMIN });
    expect(await prdOf(filed)).toEqual({ prd_url: null, prd_attachment_id: copy.id });
    expect(storage.objects.has(copy.storage_path)).toBe(true);
  });

  it("refuses the parent's PRD with a link or a file of its own, or when the parent has none", async () => {
    const id = await followUp(await parent());
    for (const own of [{ prdUrl: "https://docs.example.test/own" }, { prdFile: true }])
      expect(await edit(id, { prdFromParent: true, ...own })).toEqual({
        error: "The PRD or brief is a file or a link, not both.",
      });
    const without = await followUp(await parent({}));
    expect(await edit(without, { prdFromParent: true, title: "Mobile checkout fails" })).toEqual({
      error: "The Request this follows up has no PRD or brief to use.",
    });
    expect(await titleOf(without)).toBe("Mobile checkout");
  });

  it("saves nothing, and leaves no copy, when Storage can't copy the file", async () => {
    const id = await followUp(await parent({ file: { name: "checkout-prd.pdf", size: 2048 } }));
    storage.failCopy = true;
    expect(await edit(id, { prdFromParent: true, title: "Mobile checkout fails" })).toHaveProperty("error");
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: null });
    expect(await filesOf(id)).toHaveLength(0);
    expect(await titleOf(id)).toBe("Mobile checkout");
  });
});

describe("The Request page", () => {
  const load = async (id: string, userId = MEMBER) =>
    (await (await import("@/lib/data/requests")).loadRequestDetail({ userId, orgId: ORG, role: ROLES[userId] }, id))
      ?.request;

  it("reads a Follow-up's immediate parent with its PRD, for anyone who can see the Follow-up", async () => {
    const linkParent = await parent();
    expect((await load(await followUp(linkParent)))?.parentPrd).toEqual({
      id: linkParent,
      requestNumber: expect.any(Number),
      title: "Checkout problem",
      prdUrl: LINK,
      file: null,
    });
    const fileParent = await parent({ file: { name: "checkout-prd.pdf", size: 2048 } });
    expect((await load(await followUp(fileParent), VIEWER))?.parentPrd).toEqual({
      id: fileParent,
      requestNumber: expect.any(Number),
      title: "Checkout problem",
      prdUrl: null,
      file: { fileName: "checkout-prd.pdf", sizeBytes: 2048 },
    });
  });

  it("reads no parent when it has no PRD, nor for a Request that isn't a Follow-up, an Iteration included", async () => {
    expect((await load(await followUp(await parent({}))))?.parentPrd).toBeNull();
    // An Iteration: the same problem as a Request with a PRD, linked by hand, with the same link. Not a parent.
    const [first, second] = [await parent(), await followUp(null, { prdUrl: LINK })];
    const group = randomUUID();
    for (const id of [first, second])
      await sql`insert into same_problem_members(org_id,request_id,group_id,added_by) values (${ORG},${id},${group},${FOLLOWER})`;
    expect((await load(second))?.parentPrd).toBeNull();
  });
});
