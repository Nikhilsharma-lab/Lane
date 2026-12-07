/**
 * #532 (spec #523): the PRD link rides along with the Request form. New Request, Edit Request and "Set the goal"
 * save it through the Intake and edit actions, under the PRD's rules. Seam: those actions on the real test database,
 * with the session and the AI review faked, as goal-cards-actions.test.ts does.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { requestEditSnapshot, requestEditValues } from "@/lib/request-edit";
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_prd_intake";
const [GUEST, MEMBER, OTHER] = ["prd_intake_guest", "prd_intake_member", "prd_intake_other"];
const ROLES: Record<string, NonNullable<Session["role"]>> = { [GUEST]: "guest", [MEMBER]: "member", [OTHER]: "member" };
const session = vi.hoisted((): Session => ({ userId: "prd_intake_member", orgId: "org_prd_intake", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
vi.mock("@/lib/rate-limit", () => ({ checkAiRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/ai/triage", () => ({
  triageRequest: async () => ({
    ok: true,
    triage: { classification: "problem", reframedProblem: null, extractedSolution: null },
  }),
}));

requireTestDatabase(process.env.DATABASE_URL);
const sql = postgres(process.env.DATABASE_URL!, { max: 2, prepare: false, onnotice: () => {} });
const LINK = "https://docs.example.test/invoices-prd";
const OTHER_LINK = "https://notion.example.test/invoices-brief";
const check = {
  kind: "measurement" as const,
  version: 5 as const,
  primary: {
    key: "check" as const,
    definitionId: null,
    name: "",
    unit: "" as const,
    current: null,
    target: null,
    noBaseline: false,
    check: "custom" as const,
    checkDetails: { result: "Download an invoice", steps: "Open an order", pass: "A PDF opens" },
  },
  measurement: {
    audience: "all" as const,
    platform: "web" as const,
    windowDays: 30 as const,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [],
};
const none = { kind: "no_measurable_impact" as const, reason: "A copy change on the settings page" };
const draft = {
  title: "Invoices are hard to find",
  description: "Customers can't find where to download their invoices.",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
};

beforeAll(async () => {
  await sql`insert into organizations(id,name,slug) values (${ORG},'PRD intake','prd-intake')`;
  for (const id of Object.keys(ROLES))
    await sql`insert into profiles(id,full_name,email) values (${id},${"Name " + id},${id + "@example.test"})`;
  await addMembers(ORG, ROLES);
});
beforeEach(() => {
  vi.stubEnv("TRIAGE_TOKEN_SECRET", "prd-intake-test-secret".repeat(3));
  as(MEMBER);
});
afterAll(async () => {
  await sql`delete from organizations where id = ${ORG}`;
  await sql`delete from profiles where id in ${sql(Object.keys(ROLES))}`;
  await sql.end();
  vi.unstubAllEnvs();
});

function as(userId: string) {
  session.userId = userId;
  session.role = ROLES[userId];
}
const prdOf = async (id: string) => (await sql`select prd_url from requests where id = ${id}`)[0].prd_url;

/** Files a Request the way Intake does: the review, then the save. */
async function file(fields: Record<string, unknown>) {
  const intake = await import("../../intake/actions");
  const reviewed = await intake.runTriage({ ...draft, ...fields } as never, { orgId: ORG });
  if (!reviewed.success) return { reviewed, id: null };
  const saved = await intake.saveRequest({ token: reviewed.token, editedProblemText: null }, { orgId: ORG });
  return { reviewed, id: (saved as { requestId?: string }).requestId ?? null };
}
async function detail(id: string) {
  const { loadRequestDetail } = await import("@/lib/data/requests");
  const loaded = await loadRequestDetail({ userId: session.userId, orgId: ORG, role: ROLES[session.userId] }, id);
  if (!loaded) throw new Error("Request not found");
  return loaded.request;
}
/** Saves Edit Request (and "Set the goal", the same form) from the values it opens with, with `changes` on top. */
async function edit(id: string, changes: Record<string, unknown>) {
  const { saveRequestEdits } = await import("./edit-actions");
  const request = (await detail(id)) as never;
  return saveRequestEdits(
    id,
    { snapshot: requestEditSnapshot(request), changes: { ...requestEditValues(request), ...changes } },
    { orgId: ORG },
  );
}

describe("New Request", () => {
  it("saves the PRD link with the Request", async () => {
    const { id } = await file({ expectedImpact: check, prdUrl: LINK });
    if (!id) throw new Error("Not saved");
    expect(await prdOf(id)).toBe(LINK);
    expect(requestEditValues((await detail(id)) as never)).toMatchObject({ prdUrl: LINK });
  });

  it("saves a Request without one: the PRD is optional while writing", async () => {
    const { id } = await file({ expectedImpact: check });
    if (!id) throw new Error("Not saved");
    expect(await prdOf(id)).toBeNull();
  });

  it("refuses a link that isn't https", async () => {
    expect((await file({ expectedImpact: check, prdUrl: "http://docs.example.test/prd" })).reviewed).toMatchObject({
      success: false,
      error: { code: "validation", field: "prdUrl", message: "Enter a complete link, including https://" },
    });
  });

  it("saves a Guest's PRD link with their submission", async () => {
    as(GUEST);
    const { id } = await file({ prdUrl: LINK });
    if (!id) throw new Error("Guest submission not saved");
    expect(await prdOf(id)).toBe(LINK);
  });
});

describe("Edit Request", () => {
  it("sets, replaces and removes the link", async () => {
    const { id } = await file({ expectedImpact: check });
    if (!id) throw new Error("Not saved");
    expect(await edit(id, { prdUrl: LINK })).toEqual({ success: true });
    expect(await prdOf(id)).toBe(LINK);
    expect(await edit(id, { prdUrl: OTHER_LINK })).toEqual({ success: true });
    expect(await prdOf(id)).toBe(OTHER_LINK);
    expect(await edit(id, { prdUrl: "" })).toEqual({ success: true });
    expect(await prdOf(id)).toBeNull();
  });

  it("keeps the link when the goal changes to No measurable impact", async () => {
    const { id } = await file({ expectedImpact: check, prdUrl: LINK });
    if (!id) throw new Error("Not saved");
    expect(await edit(id, { expectedImpact: none })).toEqual({ success: true });
    expect(await prdOf(id)).toBe(LINK);
  });

  it("refuses a link that isn't https, and another Member", async () => {
    const { id } = await file({ expectedImpact: check });
    if (!id) throw new Error("Not saved");
    expect(await edit(id, { prdUrl: "http://docs.example.test/prd" })).toEqual({
      error: "Enter a complete link, including https://",
    });
    as(OTHER);
    expect(await edit(id, { prdUrl: LINK })).toEqual({ error: "Request unavailable." });
    expect(await prdOf(id)).toBeNull();
  });
});

describe("Set the goal", () => {
  it("the Member who took on a Guest submission sets the goal and replaces the Guest's link", async () => {
    as(GUEST);
    const { id } = await file({ prdUrl: LINK });
    if (!id) throw new Error("Guest submission not saved");
    as(MEMBER);
    const { takeOnGuestSubmission } = await import("./take-on-actions");
    const [{ agreement_revision }] = await sql`select agreement_revision from requests where id=${id}`;
    expect(
      await takeOnGuestSubmission({
        orgId: ORG,
        requestId: id,
        expectedRevision: agreement_revision,
        operationId: randomUUID(),
      }),
    ).toMatchObject({ success: true });
    expect(await edit(id, { expectedImpact: check, prdUrl: OTHER_LINK })).toEqual({ success: true });
    expect(await prdOf(id)).toBe(OTHER_LINK);
    as(GUEST);
    expect(await edit(id, { prdUrl: "" })).toEqual({ error: "Request unavailable." });
    expect(await prdOf(id)).toBe(OTHER_LINK);
  });
});
