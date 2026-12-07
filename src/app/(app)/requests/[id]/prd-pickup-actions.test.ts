/**
 * #534 (#497): a Request with a Metric or a Pass/fail check needs a PRD before pickup, single or bulk. The rule reads
 * only the goal, never labels, and its reason comes after the Guest, goal and measurement-plan reasons. Real
 * database, session mocked.
 */
import { addMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";

const session = vi.hoisted((): Session => ({ userId: "", orgId: "", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

const ORG = "org_prd_pickup";
const OWNER = "user_prd_pickup_owner",
  MEMBER = "user_prd_pickup_member";
const NEEDS_PRD = "This Request requires a PRD or brief.";
const LINK = "https://docs.example.test/prd";
let connection: ReturnType<typeof postgres>;
const api = () => import("./actions");
const auth = { userId: MEMBER, orgId: ORG, role: "member" as const };

const measurement = { audience: "all", platform: "all", windowDays: 30, exactDates: false, startDate: "", endDate: "" };
const metric = {
  kind: "measurement",
  version: 2,
  primary: { key: "conversion", name: "", unit: "percent", current: 40, target: 80, noBaseline: false, check: "" },
  measurement,
  guardrails: [],
};
const check = {
  ...metric,
  version: 5,
  primary: {
    ...metric.primary,
    key: "check",
    unit: "",
    current: null,
    target: null,
    check: "custom",
    checkDetails: { result: "Download an invoice", steps: "Open an order.", pass: "A PDF opens." },
  },
};
const incomplete = { ...metric, primary: { ...metric.primary, current: null } };

type Seed = {
  goal?: object | null;
  reason?: string | null;
  prd?: "link" | "file" | null;
  type?: string | null;
  labels?: string[] | null;
  guest?: "waiting" | "taken_on";
};
async function seed({ goal = metric, reason = null, prd = null, type = "improvement", labels = null, guest }: Seed) {
  const id = randomUUID();
  await connection`insert into requests (id,org_id,title,description,created_by,request_type,label_keys,expected_impact,no_measurable_impact_reason,guest_submission,taken_on_by,taken_on_at)
    values (${id},${ORG},${`PRD pickup ${id.slice(0, 8)}`},'Context',${OWNER},${type}::request_type,${labels},
      ${goal ? connection.json(goal as never) : null}::jsonb,${reason},${Boolean(guest)},
      ${guest === "taken_on" ? MEMBER : null},${guest === "taken_on" ? new Date() : null})`;
  if (prd === "link") await connection`update requests set prd_url = ${LINK} where id = ${id}`;
  if (prd === "file") {
    const file = randomUUID();
    await connection`insert into request_attachments (id,org_id,request_id,uploaded_by,storage_path,file_name,mime_type,size_bytes,uploaded_at)
      values (${file},${ORG},${id},${OWNER},${`${ORG}/${id}/prd/${file}`},'brief.pdf','application/pdf',1024,now())`;
    await connection`update requests set prd_attachment_id = ${file} where id = ${id}`;
  }
  return id;
}
const statusOf = async (id: string) =>
  (await connection`select status::text as status, assigned_to from requests where id = ${id}`)[0];
const pickUp = async (id: string) => (await api()).pickUpRequest(id, { orgId: ORG });

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  connection = postgres(process.env.DATABASE_URL!, { max: 2, prepare: false });
  await connection`insert into organizations(id,name,slug) values (${ORG},'PRD pickup','prd-pickup')`;
  for (const id of [OWNER, MEMBER])
    await connection`insert into profiles(id,full_name,email) values (${id},${id},${id + "@example.test"})`;
  await addMembers(ORG, { [OWNER]: "member", [MEMBER]: "member" });
});
beforeEach(() => Object.assign(session, { userId: MEMBER, role: "member", orgId: ORG }));
afterAll(async () => {
  if (!connection) return;
  await connection`delete from organizations where id = ${ORG}`;
  await connection`delete from profiles where id in (${OWNER},${MEMBER})`;
  await connection.end();
});

describe("Pick up and the PRD", () => {
  it.each([
    ["a Metric goal", metric],
    ["a Pass/fail check", check],
  ])("refuses %s without a PRD, and writes nothing", async (_, goal) => {
    const id = await seed({ goal });
    expect(await pickUp(id)).toEqual({ error: NEEDS_PRD });
    expect(await statusOf(id)).toEqual({ status: "open", assigned_to: null });
    expect(await connection`select id from notifications where request_id = ${id}`).toHaveLength(0);
  });

  it.each(["link", "file"] as const)("picks up a measured Request whose PRD is a %s", async (prd) => {
    for (const goal of [metric, check]) {
      const id = await seed({ goal, prd });
      expect(await pickUp(id)).toEqual({ success: true });
      expect(await statusOf(id)).toEqual({ status: "in_progress", assigned_to: MEMBER });
    }
  });

  it("needs no PRD for No measurable impact", async () => {
    const id = await seed({ goal: null, reason: "A copy change" });
    expect(await pickUp(id)).toEqual({ success: true });
  });

  it("reads only the goal: labels make no difference", async () => {
    const bug = await seed({ type: "bug", labels: ["bug"] });
    expect(await pickUp(bug)).toEqual({ error: NEEDS_PRD });
    const noLabels = await seed({ type: null, goal: null, reason: "Design debt" });
    expect(await pickUp(noLabels)).toEqual({ success: true });
  });

  it("reports the Guest, goal and measurement-plan reasons before the PRD", async () => {
    expect(await pickUp(await seed({ guest: "waiting" }))).toEqual({
      error: "Take this Guest submission on before picking it up.",
    });
    expect(await pickUp(await seed({ guest: "taken_on", goal: null }))).toEqual({
      error: "Set the goal before picking up this Request.",
    });
    expect(await pickUp(await seed({ goal: incomplete }))).toEqual({
      error: "Add the current value before picking up this Request.",
    });
  });

  it("bulk pickup moves the ready Requests and names the rest", async () => {
    const withLink = await seed({ prd: "link" });
    const without = await seed({});
    const noMeasure = await seed({ goal: null, reason: "An asset" });
    const result = await (await api()).pickUpRequests([withLink, without, noMeasure], { orgId: ORG });
    expect([...result.moved].sort()).toEqual([withLink, noMeasure].sort());
    expect(result.failed).toEqual([{ id: without, error: NEEDS_PRD }]);
    expect(await statusOf(without)).toEqual({ status: "open", assigned_to: null });
  });
});

describe("What the list and the Request page read", () => {
  it("says why pickup is blocked and flags Open, measured Requests without a PRD", async () => {
    const { loadRequestDetail, loadRequestList } = await import("@/lib/data/requests");
    const without = await seed({});
    const withFile = await seed({ prd: "file" });
    const noMeasure = await seed({ goal: null, reason: "A copy change" });
    const waiting = await seed({ guest: "waiting" });
    const pickedUp = await seed({});
    await connection`update requests set status = 'in_progress', assigned_to = ${MEMBER} where id = ${pickedUp}`;
    const rows = (await loadRequestList(auth)).rows;
    const row = (id: string) => rows.find((item) => item.id === id)!;
    expect(row(without)).toMatchObject({ needsPrd: true, pickupBlockedReason: { code: "prd", reason: NEEDS_PRD } });
    expect((await loadRequestDetail(auth, without))?.request.pickupBlockedReason).toEqual(
      row(without).pickupBlockedReason,
    );
    expect(row(withFile)).toMatchObject({ needsPrd: false, pickupBlockedReason: null });
    expect(row(noMeasure)).toMatchObject({ needsPrd: false, pickupBlockedReason: null });
    expect(row(waiting)).toMatchObject({ needsPrd: false, pickupBlockedReason: { code: "take_on_first" } });
    expect(row(pickedUp)).toMatchObject({ needsPrd: false, pickupBlockedReason: null });
    expect(row(without)).not.toHaveProperty("prdUrl");
  });

  it("flags a Request again when its PRD is removed while Open", async () => {
    const { loadRequestList } = await import("@/lib/data/requests");
    const id = await seed({ prd: "link" });
    await connection`update requests set prd_url = null where id = ${id}`;
    expect((await loadRequestList(auth)).rows.find((item) => item.id === id)).toMatchObject({ needsPrd: true });
  });
});
