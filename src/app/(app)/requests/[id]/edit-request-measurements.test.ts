import { randomUUID } from "node:crypto";
import { seedStarterMetrics } from "@/test/starter-metrics";
import { requireTestDatabase } from "@/test/test-database";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { requestEditSnapshot } from "@/lib/request-edit";
import { base, input, plan } from "./edit-request-fixtures";
const session = vi.hoisted((): Session => ({ userId: "edit-owner", orgId: "org-edit", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
let sql: ReturnType<typeof postgres>, id: string;
const save = async (changes: ReturnType<typeof input>, token?: string, snapshot = base()) =>
  (await import("./edit-actions")).saveRequestEdits(id, { snapshot, changes, token }, { orgId: "org-edit" });
beforeAll(async () => {
  const u = new URL(process.env.DATABASE_URL!);
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(u.toString(), { max: 2 });
  await sql`insert into organizations(id,name,slug) values ('org-edit','Edit','edit-test')`;
  // Older Requests name starter metrics, which a workspace from before #530 still has.
  await seedStarterMetrics(sql, "org-edit");
  await sql`insert into profiles(id,full_name,email) values ('edit-owner','Owner','edit@example.test'), ('edit-admin','Admin','edit-admin@example.test')`;
  vi.stubEnv("TRIAGE_TOKEN_SECRET", "edit-test-secret".repeat(4));
});
beforeEach(async () => {
  session.userId = "edit-owner";
  session.orgId = "org-edit";
  session.role = "member";
  id = randomUUID();
  await sql`insert into requests(id,org_id,title,description,created_by,request_type,priority,expected_impact) values (${id},'org-edit',${input().title},${input().description},'edit-owner','improvement','high',${sql.json(plan)})`;
});
afterAll(async () => {
  await sql`delete from organizations where id='org-edit'`;
  await sql`delete from profiles where id in ('edit-owner','edit-admin')`;
  await sql.end();
  vi.unstubAllEnvs();
});
it("saves guardrail definitions, target and supporting context without AI review", async () => {
  const x = input();
  x.expectedImpact.guardrails[0].limit = 8;
  x.expectedImpact.primary.target = 80;
  x.usefulLink = "https://example.com/research";
  expect(await save(x)).toMatchObject({ success: true });
  const [row] = await sql`select expected_impact,useful_link,status::text from requests where id=${id}`;
  expect(row).toMatchObject({ expected_impact: x.expectedImpact, useful_link: x.usefulLink, status: "open" });
});
it.each(["other-user", "other-workspace", "in_progress", "done"])("rejects %s edits", async (kind) => {
  if (kind === "other-user") session.userId = "someone-else";
  else if (kind === "other-workspace") session.orgId = "other-org";
  else await sql`update requests set status=${kind}::request_status where id=${id}`;
  expect(await save(input())).toHaveProperty("error");
});
it("rejects stale edits instead of overwriting another save", async () => {
  const x = input();
  x.expectedImpact.guardrails[0].limit = 9;
  expect(await save(x)).toMatchObject({ success: true });
  expect(await save(input())).toHaveProperty("error");
});
it("rejects invalid guardrail values", async () => {
  const x = input();
  x.expectedImpact.guardrails[0].limit = 101;
  expect(await save(x)).toHaveProperty("error");
});
it("preserves the Request-type constraint for no baseline", async () => {
  const x = input();
  x.expectedImpact.primary.noBaseline = true;
  expect(await save(x)).toHaveProperty("error");
});
it.each([
  {
    kind: "metric",
    metric: "Revenue per visit",
    baseline: null,
    target: 12.5,
    unit: "USD / visit",
    source: "Saved report",
    reviewAfterDays: 45,
    guardrail: { metric: "Refund cost", operator: "at_most", limit: 3.5, unit: "USD" },
  },
  {
    kind: "verification",
    result: "Customers can recover their saved basket.",
    source: "Customer session",
    reviewAfterDays: 21,
  },
])("preserves older $kind measurements on save", async (expectedImpact) => {
  await sql`update requests set expected_impact=${sql.json(expectedImpact)} where id=${id}`;
  const changes = { ...input(), expectedImpact };
  const { requestEditSchema } = await import("@/lib/request-edit");
  const parsed = requestEditSchema.parse(changes);
  const result = await (await import("./edit-actions")).saveRequestEdits(
    id,
    { snapshot: requestEditSnapshot(parsed), changes: parsed },
    { orgId: "org-edit" },
  );
  expect(result).toMatchObject({ success: true });
  const [saved] = await sql`select expected_impact from requests where id=${id}`;
  expect(saved.expected_impact).toEqual(expectedImpact);
});
it("saves and reloads the complete editor fields on an older Request", async () => {
  const original = {
    kind: "metric" as const,
    metric: "Revenue per visit",
    baseline: 0,
    target: 12.5,
    unit: "USD / visit",
    source: "Saved report",
    reviewAfterDays: 45,
    guardrail: { metric: "Refund cost", operator: "at_most" as const, limit: 3.5, unit: "USD" },
  };
  await sql`update requests set expected_impact=${sql.json(original)} where id=${id}`;
  const { measurementEditorValue, measurementEditorChanges } = await import("@/lib/request-measurement-editor");
  const { requestEditSchema } = await import("@/lib/request-edit");
  const editor = measurementEditorValue(original);
  editor.measurement = {
    ...editor.measurement,
    audience: "custom",
    audienceName: "Returning buyers",
    platform: "web",
    exactDates: true,
    startDate: "2026-10-01",
    endDate: "2026-10-15",
  };
  editor.guardrails[0].current = 2;
  // A metric added now comes from the Metrics library (#198); this older format saves its name.
  editor.guardrails.push({ ...editor.guardrails[0], key: "events", name: "Action count", unit: "count", limit: 5 });
  const changes = requestEditSchema.parse({ ...input(), expectedImpact: measurementEditorChanges(editor, original) });
  const result = await (await import("./edit-actions")).saveRequestEdits(
    id,
    { snapshot: requestEditSnapshot({ ...input(), expectedImpact: original }), changes },
    { orgId: "org-edit" },
  );
  expect(result).toMatchObject({ success: true });
  const [row] = await sql`select expected_impact from requests where id=${id}`;
  expect(row.expected_impact).toMatchObject(original);
  expect(measurementEditorValue(row.expected_impact)).toEqual(editor);
  expect(
    requestEditSchema.safeParse({
      ...changes,
      expectedImpact: {
        ...row.expected_impact,
        measurement: { ...row.expected_impact.measurement, endDate: "2026-02-30" },
      },
    }).success,
  ).toBe(false);
  expect(
    requestEditSchema.safeParse({ ...changes, expectedImpact: { ...row.expected_impact, noBaseline: true } }).success,
  ).toBe(false);
});
it("saves scope on a historical Request without inventing a metric, and reloads it", async () => {
  await sql`update requests set expected_impact=null where id=${id}`;
  const original = { ...input(), expectedImpact: null };
  const partial = {
    kind: "metric",
    metric: "",
    baseline: null,
    target: null,
    unit: "",
    source: "",
    reviewAfterDays: null,
    measurement: { audience: "returning", platform: "web", exactDates: false, startDate: "", endDate: "" },
  };
  const action = (await import("./edit-actions")).saveRequestEdits;
  expect(
    await action(
      id,
      { snapshot: requestEditSnapshot(original), changes: { ...original, expectedImpact: partial } },
      { orgId: "org-edit" },
    ),
  ).toEqual({ success: true });
  const [row] = await sql`select * from requests where id=${id}`;
  expect(row.expected_impact).toBeNull();
  expect(row.measurement_draft).toEqual(partial);
  expect(row.title).toBe(original.title);
  expect(row.description).toBe(original.description);
  expect(row.priority).toBe("high");
  expect(row.affected_people).toBeNull();
  expect(row.useful_link).toBeNull();
  const { requestEditValues } = await import("@/lib/request-edit");
  const reopened = requestEditValues({ ...original, measurementDraft: row.measurement_draft });
  expect(reopened.expectedImpact).toEqual(partial);
  expect(
    await action(
      id,
      { snapshot: requestEditSnapshot({ ...original, measurementDraft: row.measurement_draft }), changes: reopened },
      { orgId: "org-edit" },
    ),
  ).toEqual({ success: true });
  const { requestSchema } = await import("@/lib/request-schema");
  expect(requestSchema.safeParse(reopened).success).toBe(false);
});
it("does not let a completed measurement be downgraded to an incomplete draft", async () => {
  expect(
    await (await import("./edit-actions")).saveRequestEdits(
      id,
      {
        snapshot: base(),
        changes: {
          ...input(),
          expectedImpact: {
            kind: "metric",
            metric: "",
            unit: "",
            baseline: null,
            target: null,
            source: "",
            reviewAfterDays: null,
          },
        },
      },
      { orgId: "org-edit" },
    ),
  ).toHaveProperty("error");
  const [row] = await sql`select expected_impact from requests where id=${id}`;
  expect(row.expected_impact).toEqual(plan);
});
it("promotes a completed historical draft and rejects stale partial saves", async () => {
  const draft = {
    kind: "metric" as const,
    metric: "",
    unit: "",
    baseline: null,
    target: null,
    source: "",
    reviewAfterDays: null,
  };
  await sql`update requests set expected_impact=null, measurement_draft=${sql.json(draft)} where id=${id}`;
  const stored = { ...input(), expectedImpact: null, measurementDraft: draft };
  const action = (await import("./edit-actions")).saveRequestEdits;
  const completed = { ...draft, metric: "Action count", unit: "count", target: 20, reviewAfterDays: 14 };
  expect(
    await action(
      id,
      { snapshot: requestEditSnapshot(stored), changes: { ...input(), expectedImpact: completed } },
      { orgId: "org-edit" },
    ),
  ).toEqual({ success: true });
  const [row] = await sql`select expected_impact,measurement_draft from requests where id=${id}`;
  expect(row).toEqual({ expected_impact: completed, measurement_draft: null });
  expect(
    await action(
      id,
      { snapshot: requestEditSnapshot(stored), changes: { ...input(), expectedImpact: draft } },
      { orgId: "org-edit" },
    ),
  ).toHaveProperty("error");
});
it("refuses a typed metric the Metrics library doesn't have on an older Request (#198)", async () => {
  const original = {
    kind: "metric" as const,
    metric: "Revenue per visit",
    baseline: 0,
    target: 12.5,
    unit: "USD / visit",
    source: "Saved report",
    reviewAfterDays: 45,
  };
  await sql`update requests set expected_impact=${sql.json(original)} where id=${id}`;
  const action = (await import("./edit-actions")).saveRequestEdits;
  const snapshot = requestEditSnapshot({ ...input(), expectedImpact: original });
  expect(
    await action(
      id,
      { snapshot, changes: { ...input(), expectedImpact: { ...original, metric: "Revenue per order" } } },
      { orgId: "org-edit" },
    ),
  ).toEqual({ error: "Pick each metric from the Metrics library." });
  // Keeping the saved typed metric, or picking one from the library, is fine.
  expect(
    await action(
      id,
      { snapshot, changes: { ...input(), expectedImpact: { ...original, target: 13 } } },
      { orgId: "org-edit" },
    ),
  ).toEqual({ success: true });
});

it("allows a workspace admin to edit another creator's Open Request without changing ownership", async () => {
  session.userId = "edit-admin";
  session.role = "admin";
  const changes = input();
  changes.expectedImpact.primary.target = 82;
  expect(await save(changes)).toMatchObject({ success: true });
  const [row] = await sql`select created_by,expected_impact from requests where id=${id}`;
  expect(row.created_by).toBe("edit-owner");
  expect(row.expected_impact.primary.target).toBe(82);
});
it.each(["in_progress", "done"])("admin cannot edit %s Requests", async (status) => {
  session.userId = "edit-admin";
  session.role = "admin";
  await sql`update requests set status=${status}::request_status where id=${id}`;
  expect(await save(input())).toHaveProperty("error");
});
