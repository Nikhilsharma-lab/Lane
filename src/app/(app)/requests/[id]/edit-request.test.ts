import { randomUUID } from "node:crypto";
import { seedStarterMetrics } from "@/test/starter-metrics";
import { requireTestDatabase } from "@/test/test-database";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { createTriageToken } from "@/lib/triage-token";
import { requestEditSnapshot } from "@/lib/request-edit";
const session = vi.hoisted((): Session => ({ userId: "edit-owner", orgId: "org-edit", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
let sql: ReturnType<typeof postgres>, id: string;
const plan = {
  kind: "measurement" as const,
  version: 2 as const,
  primary: {
    key: "conversion" as const,
    name: "",
    unit: "percent" as const,
    current: 62,
    target: 75,
    noBaseline: false,
    check: "" as const,
  },
  measurement: {
    audience: "all" as const,
    platform: "web" as const,
    windowDays: 14 as const,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [
    {
      key: "support" as const,
      name: "",
      unit: "percent" as const,
      current: 4,
      noBaseline: false as const,
      operator: "at_most" as const,
      limit: 6,
    },
  ],
};
const input = () => ({
  title: "Delivery costs appear late",
  description: "Customers leave when delivery costs appear at payment.",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
  projectId: null,
  requestType: "improvement" as const,
  priority: "high" as const,
  expectedImpact: structuredClone(plan),
  reframedProblem: null as string | null,
  extractedSolution: null as string | null,
});
const base = () => requestEditSnapshot(input());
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
it("requires a matching signed review when the description changes", async () => {
  const x = input();
  x.description = "Customers leave checkout when the delivery cost appears at the last step.";
  expect(await save(x)).toHaveProperty("error");
  const token = createTriageToken(
    x,
    { classification: "problem", reframedProblem: null, extractedSolution: null },
    { orgId: "org-edit", userId: "edit-owner" },
    id,
  );
  expect(await save(x, token)).toMatchObject({ success: true });
});
it("rejects a review for different content", async () => {
  const x = input();
  x.description = "A changed description without its review.";
  const token = createTriageToken(
    input(),
    { classification: "problem", reframedProblem: null, extractedSolution: null },
    { orgId: "org-edit", userId: "edit-owner" },
    id,
  );
  expect(await save(x, token)).toHaveProperty("error");
});
// #280 (B8): the wording check reads the description. A title-only edit keeps the saved classification, "Problem to
// solve" and "Suggested change" with no review; a description change is reviewed with the title it was checked with.
it("keeps the saved classification and framing on a title-only edit, with no review", async () => {
  await sql`update requests set classification='hybrid', reframed_problem='Customers abandon checkout after unexpected delivery costs.', extracted_solution='Display delivery costs earlier.' where id=${id}`;
  const saved = {
    ...input(),
    reframedProblem: "Customers abandon checkout after unexpected delivery costs.",
    extractedSolution: "Display delivery costs earlier.",
  };
  const x = { ...saved, title: "Delivery costs show only at payment" };
  expect(await save(x, undefined, requestEditSnapshot(saved))).toMatchObject({ success: true });
  const [row] =
    await sql`select title, classification::text, reframed_problem, extracted_solution from requests where id=${id}`;
  expect(row).toEqual({
    title: "Delivery costs show only at payment",
    classification: "hybrid",
    reframed_problem: "Customers abandon checkout after unexpected delivery costs.",
    extracted_solution: "Display delivery costs earlier.",
  });
});
it("refuses a description review that was run with another title", async () => {
  const x = input();
  x.description = "Customers leave checkout when the delivery cost appears at the last step.";
  const token = createTriageToken(
    { ...x, title: "An older title" },
    { classification: "problem", reframedProblem: null, extractedSolution: null },
    { orgId: "org-edit", userId: "edit-owner" },
    id,
  );
  expect(await save(x, token)).toHaveProperty("error");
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
it("requires confirmed framing for a hybrid review", async () => {
  const x = input();
  x.description = "Make delivery costs visible earlier, because customers leave at payment.";
  const token = createTriageToken(
    x,
    {
      classification: "hybrid",
      reframedProblem: "Customers abandon checkout after unexpected delivery costs.",
      extractedSolution: "Display delivery costs earlier.",
    },
    { orgId: "org-edit", userId: "edit-owner" },
    id,
  );
  expect(await save(x, token)).toHaveProperty("error");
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

const reviewer = { orgId: "org-edit", userId: "edit-owner" };
const hybrid = {
  reframedProblem: "Customers abandon checkout after unexpected delivery costs.",
  extractedSolution: "Display delivery costs earlier.",
};
const storeFraming = async (
  classification: string,
  framing: { reframedProblem: string | null; extractedSolution: string | null },
) => {
  await sql`update requests set classification=${classification}::classification, reframed_problem=${framing.reframedProblem}, extracted_solution=${framing.extractedSolution} where id=${id}`;
  return requestEditSnapshot({ ...input(), ...framing });
};
const framingRow = async () =>
  (await sql`select classification::text, reframed_problem, extracted_solution from requests where id=${id}`)[0];

it("refuses a new-Request review for an edit", async () => {
  const x = input();
  x.description = "Customers leave checkout early.";
  const token = createTriageToken(
    x,
    { classification: "problem", reframedProblem: null, extractedSolution: null },
    reviewer,
  );
  expect(await save(x, token)).toEqual({ error: "Review the changed description before saving." });
});
it("saves the reviewed suggested change, not one the browser sends", async () => {
  const x = {
    ...input(),
    description: "Make delivery costs visible earlier.",
    reframedProblem: hybrid.reframedProblem,
    extractedSolution: "Something the review never saw.",
  };
  const token = createTriageToken(x, { classification: "hybrid", ...hybrid }, reviewer, id);
  expect(await save(x, token)).toMatchObject({ success: true });
  expect(await framingRow()).toEqual({
    classification: "hybrid",
    reframed_problem: hybrid.reframedProblem,
    extracted_solution: hybrid.extractedSolution,
  });
});
it("drops framing a problem review doesn't carry", async () => {
  const x = { ...input(), description: "Customers leave checkout early.", ...hybrid };
  const token = createTriageToken(
    x,
    { classification: "problem", reframedProblem: null, extractedSolution: null },
    reviewer,
    id,
  );
  expect(await save(x, token)).toMatchObject({ success: true });
  expect(await framingRow()).toEqual({ classification: "problem", reframed_problem: null, extracted_solution: null });
});
it("lets unchanged wording keep its judgement while its framing is reworded", async () => {
  const snapshot = await storeFraming("hybrid", hybrid);
  const reworded = {
    reframedProblem: "Customers abandon checkout when delivery costs surprise them.",
    extractedSolution: "Show delivery costs on the basket.",
  };
  expect(await save({ ...input(), ...reworded }, undefined, snapshot)).toMatchObject({ success: true });
  expect(await framingRow()).toEqual({
    classification: "hybrid",
    reframed_problem: reworded.reframedProblem,
    extracted_solution: reworded.extractedSolution,
  });
});
it("never empties the framing of unchanged wording", async () => {
  const snapshot = await storeFraming("hybrid", hybrid);
  expect(await save({ ...input(), ...hybrid, extractedSolution: "   " }, undefined, snapshot)).toEqual({
    error: "Keep the suggested change, or change the description and review again.",
  });
  expect(await save({ ...input(), ...hybrid, reframedProblem: null }, undefined, snapshot)).toEqual({
    error: "Keep the problem to solve, or change the description and review again.",
  });
  expect(await framingRow()).toEqual({
    classification: "hybrid",
    reframed_problem: hybrid.reframedProblem,
    extracted_solution: hybrid.extractedSolution,
  });
});
it("adds no framing to a problem whose wording is unchanged", async () => {
  const snapshot = await storeFraming("problem", { reframedProblem: null, extractedSolution: null });
  expect(await save({ ...input(), ...hybrid }, undefined, snapshot)).toMatchObject({ success: true });
  expect(await framingRow()).toEqual({ classification: "problem", reframed_problem: null, extracted_solution: null });
});

// #280 (B9): what the Edit dialog treats as a change that clears review answers, the same fields the database's
// reset_reviews_on_edit trigger compares. Priority is not content.
it("treats wording, context, Project, labels, framing and a complete goal as content; priority and an unchanged goal not", async () => {
  const { editChangesContent, requestEditValues } = await import("@/lib/request-edit");
  const original = requestEditValues({
    ...input(),
    measurementDraft: null,
    reframedProblem: "Customers abandon checkout.",
    extractedSolution: null,
    labelKeys: ["improvement"],
  });
  const values = { ...original, expectedImpact: structuredClone(plan) };
  const framing = { reframedProblem: "Customers abandon checkout.", extractedSolution: null };
  expect(editChangesContent(values, original, framing)).toBe(false);
  expect(editChangesContent({ ...values, priority: "low" }, original, framing)).toBe(false);
  expect(editChangesContent({ ...values, title: ` ${values.title} ` }, original, framing)).toBe(false);
  expect(editChangesContent({ ...values, title: "Delivery costs show only at payment" }, original, framing)).toBe(true);
  expect(editChangesContent({ ...values, usefulLink: "https://example.com/notes" }, original, framing)).toBe(true);
  expect(editChangesContent({ ...values, projectId: randomUUID() }, original, framing)).toBe(true);
  expect(editChangesContent({ ...values, labelKeys: ["bug"] }, original, framing)).toBe(true);
  expect(editChangesContent(values, original, { ...framing, reframedProblem: "Delivery costs surprise people." })).toBe(
    true,
  );
  expect(
    editChangesContent(
      { ...values, expectedImpact: { ...plan, primary: { ...plan.primary, target: 90 } } },
      original,
      framing,
    ),
  ).toBe(true);
  // An unfinished goal is kept as a draft beside the Request, not on it.
  expect(
    editChangesContent(
      { ...values, expectedImpact: { ...plan, primary: { ...plan.primary, key: "" as never } } },
      { ...original, expectedImpact: null },
      framing,
    ),
  ).toBe(false);
});
