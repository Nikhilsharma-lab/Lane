/**
 * #532 (spec #523, #496): who may set, replace or remove a Request's PRD link, and when. Seam: the PRD action on the
 * real test database, with the session faked. The Requester (the creator, or the Member who took a Guest submission
 * on) and an Admin may while the Request is Open; a Guest may on their own submission until it is taken on.
 */
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_prd_actions";
const OTHER_ORG = "org_prd_actions_other";
const [REQUESTER, ADMIN, MEMBER, VIEWER, GUEST, OUTSIDER] = [
  "prd_requester",
  "prd_admin",
  "prd_member",
  "prd_viewer",
  "prd_guest",
  "prd_outsider",
];
const ROLES: Record<string, NonNullable<Session["role"]>> = {
  [REQUESTER]: "member",
  [ADMIN]: "admin",
  [MEMBER]: "member",
  [VIEWER]: "viewer",
  [GUEST]: "guest",
};
const PEOPLE = [...Object.keys(ROLES), OUTSIDER];
const LINK = "https://docs.example.test/prd";
const OTHER_LINK = "https://notion.example.test/brief";
const metric = {
  kind: "metric",
  metric: "Signup completion",
  baseline: null,
  target: 70,
  unit: "%",
  source: "Signup funnel",
  reviewAfterDays: 30,
};

// A blank userId is a signed-out visitor.
const session = vi.hoisted((): Session => ({ userId: "", orgId: "", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));

requireTestDatabase(process.env.DATABASE_URL);
const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, onnotice: () => {} });

beforeAll(async () => {
  await sql`insert into organizations(id,name,slug) values (${ORG},'PRD actions','prd-actions'), (${OTHER_ORG},'PRD elsewhere','prd-elsewhere')`;
  for (const id of PEOPLE)
    await sql`insert into profiles(id,full_name,email) values (${id},${"Name " + id},${id + "@example.test"})`;
  await addMembers(ORG, ROLES);
  await addMembers(OTHER_ORG, { [OUTSIDER]: "admin" });
});
beforeEach(() => as(REQUESTER));
afterAll(async () => {
  await sql`delete from organizations where id in ${sql([ORG, OTHER_ORG])}`;
  await sql`delete from profiles where id in ${sql(PEOPLE)}`;
  await sql.end();
});

function as(userId: string, orgId = ORG) {
  session.userId = userId;
  session.orgId = orgId;
  session.role = userId === OUTSIDER ? "admin" : ROLES[userId];
}
const signOut = () => {
  session.userId = "";
};

async function measuredRequest(createdBy = REQUESTER) {
  const [row] = await sql`insert into requests(org_id,title,description,created_by,expected_impact,guest_submission)
    values (${ORG},'Invoices are hard to find','Customers can’t find their invoices.',${createdBy},${createdBy === GUEST ? null : sql.json(metric)}::jsonb,${createdBy === GUEST})
    returning id`;
  return row.id as string;
}
const prdOf = async (id: string) => (await sql`select prd_url from requests where id = ${id}`)[0].prd_url;
const pickUp = (id: string) => sql`update requests set status = 'in_progress' where id = ${id}`;
async function setLink(id: string, link: string, orgId = ORG) {
  const { setRequestPrdLink } = await import("./prd-actions");
  return setRequestPrdLink(id, link, { orgId });
}

describe("Setting a Request's PRD link", () => {
  it.each([
    ["the Requester", REQUESTER],
    ["an Admin", ADMIN],
  ])("%s may set, replace and remove it while the Request is Open", async (_, person) => {
    const id = await measuredRequest();
    as(person);
    expect(await setLink(id, LINK)).toEqual({ success: true });
    expect(await prdOf(id)).toBe(LINK);
    expect(await setLink(id, OTHER_LINK)).toEqual({ success: true });
    expect(await prdOf(id)).toBe(OTHER_LINK);
    expect(await setLink(id, "")).toEqual({ success: true });
    expect(await prdOf(id)).toBeNull();
  });

  it("refuses another Member, a Viewer and a signed-out caller", async () => {
    const id = await measuredRequest();
    as(MEMBER);
    expect(await setLink(id, LINK)).toEqual({ error: "Request unavailable." });
    as(VIEWER);
    expect(await setLink(id, LINK)).toMatchObject({ error: expect.stringContaining("Viewer") });
    signOut();
    expect(await setLink(id, LINK)).toMatchObject({ sessionExpired: true });
    expect(await prdOf(id)).toBeNull();
  });

  it("refuses another workspace, whatever workspace the caller names", async () => {
    const id = await measuredRequest();
    as(OUTSIDER, OTHER_ORG);
    expect(await setLink(id, LINK, OTHER_ORG)).toEqual({ error: "Request unavailable." });
    expect(await setLink(id, LINK, ORG)).toEqual({ error: "Request unavailable." });
    expect(await prdOf(id)).toBeNull();
  });

  it.each(["http://docs.example.test/prd", "docs.example.test/prd", "javascript:alert(1)"])(
    "refuses a link that isn't https (%j)",
    async (link) => {
      const id = await measuredRequest();
      expect(await setLink(id, link)).toEqual({ error: "Enter a complete link, including https://" });
      expect(await prdOf(id)).toBeNull();
    },
  );

  it("lets a Guest change their own until it is taken on, then the Member who took it on", async () => {
    const id = await measuredRequest(GUEST);
    as(GUEST);
    expect(await setLink(id, LINK)).toEqual({ success: true });
    expect(await setLink(id, OTHER_LINK)).toEqual({ success: true });
    await sql`update requests set taken_on_by = ${MEMBER}, taken_on_at = now() where id = ${id}`;
    expect(await setLink(id, LINK)).toEqual({ error: "Request unavailable." });
    as(REQUESTER);
    expect(await setLink(id, LINK)).toEqual({ error: "Request unavailable." });
    as(MEMBER);
    expect(await setLink(id, LINK)).toEqual({ success: true });
    expect(await prdOf(id)).toBe(LINK);
  });

  it("refuses everyone after pickup, including after the goal changes to No measurable impact", async () => {
    const id = await measuredRequest();
    expect(await setLink(id, LINK)).toEqual({ success: true });
    await pickUp(id);
    const refusal = { error: "The PRD or brief can only change while the Request is Open." };
    for (const person of [REQUESTER, ADMIN]) {
      as(person);
      expect(await setLink(id, OTHER_LINK)).toEqual(refusal);
      expect(await setLink(id, "")).toEqual(refusal);
    }
    await sql`update requests set expected_impact = null, no_measurable_impact_reason = 'A copy change' where id = ${id}`;
    expect(await setLink(id, "")).toEqual(refusal);
    expect(await prdOf(id)).toBe(LINK);
  });
});
