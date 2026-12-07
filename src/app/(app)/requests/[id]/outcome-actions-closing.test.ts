import { setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import postgres from "postgres";
import { afterAll, beforeAll, afterEach, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { at, context, conversion, measured, orgId, roles } from "./outcome-actions-fixtures";
const session = vi.hoisted((): Session => ({ userId: "outcome_owner", orgId: "org_outcome", role: "member" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
const connection = postgres(requireTestDatabase(process.env.DATABASE_URL).url, { max: 6, prepare: false });
beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${orgId},'Outcome tests','outcome-tests') on conflict do nothing`;
  await connection`insert into organizations(id,name,slug) values ('org_outcome_foreign','Foreign outcome tests','outcome-foreign') on conflict do nothing`;
  for (const id of Object.keys(roles))
    await connection`insert into profiles(id,full_name,email) values (${id},${id},${id + "@example.test"}) on conflict do nothing`;
  await reset();
});
const reset = async () => {
  vi.useRealTimers();
  session.userId = "outcome_owner";
  session.orgId = orgId;
  session.role = "member";
  await setMembers(orgId, roles);
};
afterEach(reset);
afterAll(() => connection.end());
/** A Done Request, optionally released on 21 October (due 28 October). */
async function fixture({ impact = conversion as postgres.JSONValue, released = true } = {}) {
  const [row] =
    await connection`insert into requests(org_id,title,description,affected_people,created_by,status,priority,expected_impact,created_at) values (${orgId},'Checkout problem','Unable to pay','All shoppers','outcome_owner','done','high',${connection.json(impact)},'2026-10-01T00:00:00Z') returning *`;
  if (released) {
    const releaseApi = await import("./release-actions");
    const result = await releaseApi.changeRequestRelease(context(row.id, 0), {
      kind: "release",
      exposureDate: "2026-10-21",
      evidence: "Full rollout in release log",
      audienceConfirmed: true,
      valueBeforeRelease: { value: 50, unit: "%" },
    });
    if (!("success" in result)) throw Error(result.error);
  }
  return row.id as string;
}
it("closes a measured outcome only from the due date, keeping baseline and target beside the immutable actual", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-25T12:00:00Z");
  const id = await fixture();
  expect(await api.changeRequestOutcome(context(id, 1), measured)).toEqual({ error: "Opens on 28 Oct." });
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    journey: { status: "measuring" },
    actions: { close: { allowed: false, reason: "Opens on 28 Oct.", opensOn: "2026-10-28" } },
  });
  await at("2026-10-28T00:00:00Z");
  const ctx = context(id, 1);
  const closed = await api.changeRequestOutcome(ctx, measured);
  expect(closed).toEqual({ success: true, revision: 2 });
  expect(await api.changeRequestOutcome(ctx, measured)).toEqual(closed);
  expect(await api.changeRequestOutcome(context(id, 2), measured)).toHaveProperty("error");
  const view = await api.readRequestOutcome(id, { orgId });
  expect(view).toMatchObject({
    state: "closed",
    agreed: {
      form: "numeric",
      baseline: 50,
      target: 80,
      unit: "%",
      guardrails: [{ metric: "User error rate", operator: "at_most", limit: 3 }],
    },
    closure: {
      kind: "measured",
      actorId: "outcome_owner",
      primary: { kind: "numeric", actual: 62, unit: "%" },
      guardrails: [{ actual: 2.5, held: true }],
      evidence: measured.evidence,
      observedFrom: "2026-10-21",
      observedTo: "2026-10-28",
      release: { exposureDate: "2026-10-21", dueDate: "2026-10-28" },
    },
  });
  const [row] = await connection`select status,priority,expected_impact from requests where id=${id}`;
  expect(row).toMatchObject({ status: "done", priority: "high", expected_impact: { primary: { target: 80 } } });
  await expect(
    connection`update requests set outcome_closure=jsonb_set(outcome_closure,'{primary,actual}','80') where id=${id}`,
  ).rejects.toThrow(/immutable/);
});
it("closes pass/fail and legacy commitments with negative or neutral results, but never without every agreed guardrail", async () => {
  const api = await import("./outcome-actions");
  await at("2026-11-30T00:00:00Z");
  const check = {
    ...conversion,
    primary: { key: "check", name: "", unit: "", current: null, target: null, noBaseline: false, check: "keyboard" },
    guardrails: [],
  };
  const legacyMetric = {
    kind: "metric",
    metric: "Checkout completion",
    baseline: null,
    target: 80,
    unit: "%",
    source: "Analytics",
    reviewAfterDays: 7,
    guardrail: { metric: "Refunds", operator: "less_than", limit: 5, unit: "%" },
  };
  const legacyVerification = {
    kind: "verification",
    result: "Keyboard checkout works",
    source: "Checklist",
    reviewAfterDays: 14,
  };
  const failedCheck = await fixture({ impact: check });
  expect(await api.changeRequestOutcome(context(failedCheck, 1), measured)).toEqual({
    error: "Record whether the check passed.",
  });
  expect(
    await api.changeRequestOutcome(context(failedCheck, 1), {
      ...measured,
      primary: { kind: "pass_fail", passed: false },
      guardrails: [],
    }),
  ).toHaveProperty("success", true);
  const metric = await fixture({ impact: legacyMetric });
  expect(await api.readRequestOutcome(metric, { orgId })).toMatchObject({
    agreed: {
      form: "numeric",
      baseline: null,
      target: 80,
      guardrails: [{ metric: "Refunds", operator: "less_than", limit: 5 }],
    },
  });
  expect(await api.changeRequestOutcome(context(metric, 1), { ...measured, guardrails: [] })).toEqual({
    error: "Record an actual value for every agreed guardrail.",
  });
  // Below target and a breached guardrail is valid learning, not a closure gate.
  expect(
    await api.changeRequestOutcome(context(metric, 1), {
      ...measured,
      primary: { kind: "numeric", actual: 40 },
      guardrails: [9],
    }),
  ).toHaveProperty("success", true);
  expect(await api.readRequestOutcome(metric, { orgId })).toMatchObject({
    closure: { primary: { actual: 40, unit: "%" }, guardrails: [{ actual: 9, held: false }] },
  });
  const verification = await fixture({ impact: legacyVerification });
  expect(
    await api.changeRequestOutcome(context(verification, 1), {
      ...measured,
      primary: { kind: "pass_fail", passed: true },
      guardrails: [],
    }),
  ).toHaveProperty("success", true);
  for (const invalid of [
    { ...measured, evidence: " " },
    { ...measured, observedFrom: "2026-10-29", observedTo: "2026-10-28" },
    { ...measured, observedTo: "2026-12-01" },
    { ...measured, primary: { kind: "numeric", actual: Number.NaN } },
    { ...measured, actorId: "outcome_admin" },
  ]) {
    const id = await fixture();
    expect(await api.changeRequestOutcome(context(id, 1), invalid)).toHaveProperty("error");
  }
  const unreleased = await fixture({ released: false });
  expect(await api.changeRequestOutcome(context(unreleased, 0), measured)).toEqual({
    error: "Opens once the release is recorded and the result is due.",
  });
});
it("closes without a result after pickup, never inventing one; before pickup the Request is deleted instead", async () => {
  const api = await import("./outcome-actions");
  const lifecycle = await import("./actions");
  await at("2026-10-22T00:00:00Z");
  const [open] =
    await connection`insert into requests(org_id,title,description,created_by,status) values (${orgId},'Not started','No agreement','outcome_owner','open') returning id`;
  expect(
    await api.changeRequestOutcome(context(open.id, 0), {
      kind: "exception",
      reasonCode: "cannot_measure",
      reason: "",
    }),
  ).toEqual({ error: "Opens once the work is picked up." });
  expect(
    await api.changeRequestOutcome(context(open.id, 0), {
      kind: "exception",
      reasonCode: "superseded",
      reason: "Old reason",
    }),
  ).toHaveProperty("error");
  const unreleased = await fixture({ released: false });
  await connection`update requests set status='in_progress' where id=${unreleased}`;
  expect(
    await api.changeRequestOutcome(context(unreleased, 0), { kind: "exception", reasonCode: "other", reason: "" }),
  ).toEqual({ error: "Say why this is closing without a result." });
  expect(
    await api.changeRequestOutcome(context(unreleased, 0), {
      kind: "exception",
      reasonCode: "other",
      reason: "Strategy changed mid-build",
    }),
  ).toEqual({ success: true, revision: 1 });
  expect(await lifecycle.markDone(unreleased, { orgId })).toEqual({
    error: "This Request is closed without a result and cannot advance.",
  });
  const [row] = await connection`select status,outcome_closure,exception_closure from requests where id=${unreleased}`;
  expect(row).toMatchObject({
    status: "in_progress",
    outcome_closure: null,
    exception_closure: { version: 1, reasonCode: "other", release: null, actorId: "outcome_owner" },
  });
  expect(await api.readRequestOutcome(unreleased, { orgId })).toMatchObject({
    state: "closed",
    closure: { kind: "exception", reasonCode: "other", reason: "Strategy changed mid-build" },
  });
  const released = await fixture();
  expect(
    await api.changeRequestOutcome(context(released, 1), { kind: "exception", reasonCode: "rolled_back", reason: "" }),
  ).toHaveProperty("success", true);
  expect(await api.readRequestOutcome(released, { orgId })).toMatchObject({
    closure: { reasonCode: "rolled_back", release: { exposureDate: "2026-10-21" } },
  });
  const releaseApi = await import("./release-actions");
  expect(
    await releaseApi.changeRequestRelease(context(released, 2), {
      kind: "void",
      reason: "Undo closure",
      neverExposed: true,
    }),
  ).toEqual({ error: "This Request is closed." });
  const unavailable = await fixture();
  expect(
    await api.changeRequestOutcome(context(unavailable, 1), {
      kind: "exception",
      reasonCode: "cannot_measure",
      reason: "Analytics outage lost October data",
    }),
  ).toHaveProperty("success", true);
});
it("duplicate closure submissions from one tab or two produce exactly one durable result", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  const ctx = context(id, 1);
  expect(await Promise.all([api.changeRequestOutcome(ctx, measured), api.changeRequestOutcome(ctx, measured)])).toEqual(
    [
      { success: true, revision: 2 },
      { success: true, revision: 2 },
    ],
  );
  const other = await fixture();
  const raced = await Promise.all([
    api.changeRequestOutcome(context(other, 1), measured),
    api.changeRequestOutcome(context(other, 1), {
      kind: "exception",
      reasonCode: "cannot_measure",
      reason: "Second tab",
    }),
  ]);
  expect(raced.filter((r) => "success" in r)).toHaveLength(1);
  const [row] =
    await connection`select (outcome_closure is null)::int + (exception_closure is null)::int as open_slots from requests where id=${other}`;
  expect(row.open_slots).toBe(1);
});
it("#279: a measured result is observed from the release date on, never before it", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  expect(await api.changeRequestOutcome(context(id, 1), { ...measured, observedFrom: "2026-10-20" })).toEqual({
    error: "The observation can’t start before the release on 21 Oct.",
  });
  expect(await api.changeRequestOutcome(context(id, 1), { ...measured, observedFrom: "2026-10-21" })).toEqual({
    success: true,
    revision: 2,
  });
});
