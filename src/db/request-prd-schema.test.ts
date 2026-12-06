import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// #532 (#496): a Request's PRD is one link or one file, and it is fixed once the Request leaves Open. The database
// is the last line of defence, so these write rows directly, past every action's own check.
const ORG = "org_request_prd_schema";
const USER = "user_request_prd_schema";
const LINK = "https://docs.example.test/prd";
const metric = {
  kind: "metric",
  metric: "Signup completion",
  baseline: null,
  target: 70,
  unit: "%",
  source: "Signup funnel",
  reviewAfterDays: 30,
};
const noResult = {
  version: 1,
  kind: "exception",
  reasonCode: "rolled_back",
  reason: "Rolled back",
  actorId: USER,
  ownerId: USER,
  closedAt: "2026-10-03T00:00:00Z",
  operationId: randomUUID(),
  fingerprint: "a".repeat(64),
  release: null,
  revision: 1,
};
const fact = {
  exposureDate: "2026-10-01",
  audience: "All shoppers",
  evidence: "Rollout log",
  dueDate: "2026-11-10",
  startDate: "2026-10-01",
  windowKind: "relative",
};
const released = {
  version: 1,
  ownerId: USER,
  release: fact,
  history: [
    {
      operationId: randomUUID(),
      fingerprint: "a".repeat(64),
      actorId: USER,
      at: "2026-10-02T00:00:00Z",
      input: { kind: "release" },
      previousRelease: null,
      release: fact,
      previousOwnerId: USER,
      ownerId: USER,
      revision: 1,
    },
  ],
};
let connection: ReturnType<typeof postgres>;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  connection = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  await connection`insert into organizations (id,name,slug) values (${ORG},'PRD schema','prd-schema')`;
  await connection`insert into profiles (id,full_name,email) values (${USER},'PRD schema','prd-schema@example.test')`;
});
// A Closed Request can't be deleted (protect_request_closure), so its workspace stays until the next reset, as in
// request-outcome-schema.test.ts.
afterAll(() => connection?.end());

type Shape = { status?: string; releaseState?: unknown; exceptionClosure?: unknown; prdUrl?: string | null };
const insertRequest = async ({
  status = "open",
  releaseState = null,
  exceptionClosure = null,
  prdUrl = null,
}: Shape) => {
  const [row] =
    await connection`insert into requests (org_id,title,description,created_by,status,expected_impact,release_state,exception_closure,prd_url)
    values (${ORG},'PRD','Needs a brief',${USER},${status},${connection.json(metric)}::jsonb,${releaseState ? connection.json(releaseState as never) : null},${exceptionClosure ? connection.json(exceptionClosure as never) : null},${prdUrl})
    returning id`;
  return row.id as string;
};
const insertFile = async (requestId: string) => {
  const id = randomUUID();
  await connection`insert into request_attachments (id,org_id,request_id,uploaded_by,storage_path,file_name,mime_type,size_bytes,uploaded_at)
    values (${id},${ORG},${requestId},${USER},${`${ORG}/${requestId}/${id}`},'brief.pdf','application/pdf',1024,now())`;
  return id;
};
const setPrd = (requestId: string, prdUrl: string | null, prdAttachmentId: string | null = null) =>
  connection`update requests set prd_url = ${prdUrl}, prd_attachment_id = ${prdAttachmentId} where id = ${requestId}`;
const prdOf = async (requestId: string) =>
  (await connection`select prd_url, prd_attachment_id from requests where id = ${requestId}`)[0];

describe("A Request's PRD", () => {
  it("is a link or a file, never both", async () => {
    const id = await insertRequest({});
    const file = await insertFile(id);
    await expect(setPrd(id, LINK, file)).rejects.toMatchObject({ code: "23514" });
    await setPrd(id, null, file);
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: file });
  });

  it.each(["http://docs.example.test/prd", "docs.example.test/prd", "javascript:alert(1)", ""])(
    "refuses a link that isn't https (%j)",
    async (link) => {
      const id = await insertRequest({});
      await expect(setPrd(id, link)).rejects.toMatchObject({ code: "23514" });
    },
  );

  it("refuses a file from another Request", async () => {
    const id = await insertRequest({});
    const other = await insertRequest({});
    const file = await insertFile(other);
    await expect(setPrd(id, null, file)).rejects.toMatchObject({ code: "23503" });
  });
});

describe("The PRD lock", () => {
  it("lets an Open Request's PRD be set, replaced and removed", async () => {
    const id = await insertRequest({});
    await setPrd(id, LINK);
    await setPrd(id, "https://docs.example.test/other");
    const file = await insertFile(id);
    await setPrd(id, null, file);
    await setPrd(id, null);
    expect(await prdOf(id)).toEqual({ prd_url: null, prd_attachment_id: null });
  });

  it.each<[string, Shape]>([
    ["In progress", { status: "in_progress" }],
    ["Done", { status: "done" }],
    ["Measuring", { status: "done", releaseState: released }],
    ["Closed without a result", { status: "done", exceptionClosure: noResult }],
  ])("refuses any change once %s", async (_, shape) => {
    const withPrd = await insertRequest({ ...shape, prdUrl: LINK });
    await expect(setPrd(withPrd, "https://docs.example.test/other")).rejects.toThrow(/PRD/);
    await expect(setPrd(withPrd, null)).rejects.toThrow(/PRD/);
    const without = await insertRequest(shape);
    await expect(setPrd(without, LINK)).rejects.toThrow(/PRD/);
  });

  it("still refuses after the goal changes to No measurable impact", async () => {
    const id = await insertRequest({ status: "in_progress", prdUrl: LINK });
    await connection`update requests set expected_impact = null, no_measurable_impact_reason = 'Token rename' where id = ${id}`;
    await expect(setPrd(id, null)).rejects.toThrow(/PRD/);
    expect(await prdOf(id)).toMatchObject({ prd_url: LINK });
  });

  it("lets pickup and other changes through without touching the PRD", async () => {
    const id = await insertRequest({ prdUrl: LINK });
    await connection`update requests set status = 'in_progress' where id = ${id}`;
    await connection`update requests set title = 'Renamed', prd_url = ${LINK} where id = ${id}`;
    expect(await prdOf(id)).toMatchObject({ prd_url: LINK });
  });

  it("refuses a change made in the same statement as pickup", async () => {
    const id = await insertRequest({});
    await expect(
      connection`update requests set status = 'in_progress', prd_url = ${LINK} where id = ${id}`,
    ).rejects.toThrow(/PRD/);
  });

  it("refuses deleting the PRD's file after pickup, and keeps other files deletable", async () => {
    const id = await insertRequest({});
    const prd = await insertFile(id);
    const other = await insertFile(id);
    await setPrd(id, null, prd);
    await connection`update requests set status = 'in_progress' where id = ${id}`;
    await expect(connection`delete from request_attachments where id = ${prd}`).rejects.toThrow(/PRD/);
    await connection`delete from request_attachments where id = ${other}`;
    expect(await prdOf(id)).toMatchObject({ prd_attachment_id: prd });
  });

  it("lets a deleted Request and a deleted workspace take the PRD's file with them", async () => {
    const id = await insertRequest({});
    const prd = await insertFile(id);
    await setPrd(id, null, prd);
    await connection`update requests set status = 'in_progress' where id = ${id}`;
    await connection`delete from requests where id = ${id}`;
    expect(await connection`select id from request_attachments where id = ${prd}`).toHaveLength(0);

    const org = "org_request_prd_schema_gone";
    await connection`insert into organizations (id,name,slug) values (${org},'PRD gone','prd-gone')`;
    const [{ id: request }] = await connection`insert into requests (org_id,title,description,created_by)
      values (${org},'PRD','Needs a brief',${USER}) returning id`;
    const file = randomUUID();
    await connection`insert into request_attachments (id,org_id,request_id,uploaded_by,storage_path,file_name,mime_type,size_bytes,uploaded_at)
      values (${file},${org},${request},${USER},${`${org}/${request}/${file}`},'brief.pdf','application/pdf',1024,now())`;
    await setPrd(request, null, file);
    await connection`update requests set status = 'in_progress' where id = ${request}`;
    await connection`delete from organizations where id = ${org}`;
    expect(await connection`select id from requests where id = ${request}`).toHaveLength(0);
  });
});
