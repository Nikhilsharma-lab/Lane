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
it("appends attributable corrections beside the immutable closure, with lost-response retry and no rewriting", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  const fix = {
    kind: "correction",
    field: "evidence",
    correction: "The export covered 21–27 October",
    reason: "Dashboard date range was mislabelled",
  };
  expect(await api.changeRequestOutcome(context(id, 1), fix)).toEqual({
    error: "Corrections open once the Request is closed.",
  });
  await api.changeRequestOutcome(context(id, 1), measured);
  for (const invalid of [
    { ...fix, reason: "" },
    { ...fix, field: "target" },
    { ...fix, correction: " " },
  ])
    expect(await api.changeRequestOutcome(context(id, 2), invalid)).toHaveProperty("error");
  session.userId = "outcome_pm";
  expect(await api.changeRequestOutcome(context(id, 2), fix)).toEqual({
    error: "Only the Requester, outcome_owner, can add a correction.",
  });
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    actions: { correctClosure: { allowed: false, reason: "Only the Requester, outcome_owner, can add a correction." } },
  });
  session.userId = "outcome_owner";
  const ctx = context(id, 2);
  const results = await Promise.all([api.changeRequestOutcome(ctx, fix), api.changeRequestOutcome(ctx, fix)]);
  expect(results).toEqual([
    { success: true, revision: 3 },
    { success: true, revision: 3 },
  ]);
  expect(await api.changeRequestOutcome(ctx, { ...fix, correction: "Different" })).toEqual({
    error: "This retry key was used for another change.",
  });
  expect(await api.changeRequestOutcome(context(id, 2), fix)).toEqual({
    error: "Request changed. Reload before trying again.",
  });
  expect(await api.changeRequestOutcome(context(id, 3), { ...fix, field: "reason" })).toEqual({
    error: "Choose a part of this closure to correct.",
  });
  expect(
    await api.changeRequestOutcome(context(id, 3), {
      ...fix,
      field: "actual",
      correction: "Actual was 61%",
      reason: "Rounding",
      value: { kind: "numeric", actual: 61 },
    }),
  ).toEqual({ success: true, revision: 4 });
  const view = await api.readRequestOutcome(id, { orgId });
  expect(view).toMatchObject({
    closure: { evidence: measured.evidence, primary: { actual: 62 } },
    corrections: [
      { field: "evidence", actorId: "outcome_owner", reason: fix.reason },
      { field: "actual", correction: "Actual was 61%", value: { kind: "numeric", actual: 61 } },
    ],
  });
  const exceptional = await fixture();
  await api.changeRequestOutcome(context(exceptional, 1), {
    kind: "exception",
    reasonCode: "cannot_measure",
    reason: "Too few sessions",
  });
  expect(
    await api.changeRequestOutcome(context(exceptional, 2), {
      ...fix,
      field: "actual",
      correction: "Invented 61%",
      value: { kind: "numeric", actual: 61 },
    }),
  ).toEqual({ error: "Choose a part of this closure to correct." });
  expect(
    await api.changeRequestOutcome(context(exceptional, 2), {
      ...fix,
      field: "reason",
      correction: "Holiday traffic, not too few sessions",
    }),
  ).toHaveProperty("success", true);
  expect(await api.readRequestOutcome(exceptional, { orgId })).toMatchObject({
    closure: { reason: "Too few sessions" },
    corrections: [{ field: "reason" }],
  });
});
it("records the corrected value of an actual result, a number or a pass/fail answer matching the closure, beside its text", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  await api.changeRequestOutcome(context(id, 1), measured);
  const fix = {
    kind: "correction",
    field: "actual",
    correction: "The export double-counted retries",
    reason: "Wrong export",
  };
  // An actual result's Correction must say what the result was; nothing else carries a value.
  for (const invalid of [
    fix,
    { ...fix, value: { kind: "numeric", actual: Number.NaN } },
    { ...fix, field: "evidence", value: { kind: "numeric", actual: 61 } },
  ])
    expect(await api.changeRequestOutcome(context(id, 2), invalid)).toHaveProperty("error");
  expect(
    await api.changeRequestOutcome(context(id, 2), { ...fix, value: { kind: "pass_fail", passed: true } }),
  ).toEqual({ error: "Record the corrected actual value." });
  expect(await api.changeRequestOutcome(context(id, 2), { ...fix, value: { kind: "numeric", actual: 58 } })).toEqual({
    success: true,
    revision: 3,
  });
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    closure: { primary: { actual: 62 } },
    corrections: [{ field: "actual", correction: fix.correction, value: { kind: "numeric", actual: 58 } }],
  });
  const check = await fixture({
    impact: {
      ...conversion,
      primary: { key: "check", name: "", unit: "", current: null, target: null, noBaseline: false, check: "keyboard" },
      guardrails: [],
    },
  });
  await api.changeRequestOutcome(context(check, 1), {
    ...measured,
    primary: { kind: "pass_fail", passed: false },
    guardrails: [],
  });
  expect(await api.changeRequestOutcome(context(check, 2), { ...fix, value: { kind: "numeric", actual: 1 } })).toEqual({
    error: "Record whether the check passed.",
  });
  expect(
    await api.changeRequestOutcome(context(check, 2), { ...fix, value: { kind: "pass_fail", passed: true } }),
  ).toEqual({ success: true, revision: 3 });
});
it("#209: records an optional one-line What we learned with either closure, and changes it only by a Correction", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  for (const learned of ["two\nlines", "x".repeat(281)])
    expect(await api.changeRequestOutcome(context(id, 1), { ...measured, learned })).toHaveProperty("error");
  expect(
    await api.changeRequestOutcome(context(id, 1), { ...measured, learned: "  Shoppers trust the shorter form  " }),
  ).toEqual({ success: true, revision: 2 });
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    closure: { kind: "measured", learned: "Shoppers trust the shorter form" },
  });
  // Left blank, nothing is stored.
  const blank = await fixture();
  expect(await api.changeRequestOutcome(context(blank, 1), { ...measured, learned: "   " })).toHaveProperty(
    "success",
    true,
  );
  const [blankRow] =
    await connection`select outcome_closure ? 'learned' as has_learned from requests where id=${blank}`;
  expect(blankRow.has_learned).toBe(false);
  const rolledBack = await fixture();
  expect(
    await api.changeRequestOutcome(context(rolledBack, 1), {
      kind: "exception",
      reasonCode: "rolled_back",
      reason: "",
      learned: "Test on Safari first",
    }),
  ).toHaveProperty("success", true);
  expect(await api.readRequestOutcome(rolledBack, { orgId })).toMatchObject({
    closure: { kind: "exception", learned: "Test on Safari first" },
  });
  // Only the Requester corrects it, one line at a time, and the original stays.
  const fix = {
    kind: "correction",
    field: "learned",
    correction: "Shoppers trust a form with fewer fields",
    reason: "Clearer wording",
  };
  session.userId = "outcome_pm";
  expect(await api.changeRequestOutcome(context(id, 2), fix)).toEqual({
    error: "Only the Requester, outcome_owner, can add a correction.",
  });
  session.userId = "outcome_owner";
  expect(await api.changeRequestOutcome(context(id, 2), { ...fix, correction: "two\nlines" })).toHaveProperty("error");
  expect(await api.changeRequestOutcome(context(id, 2), fix)).toEqual({ success: true, revision: 3 });
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    closure: { learned: "Shoppers trust the shorter form" },
    corrections: [{ field: "learned", correction: fix.correction, actorId: "outcome_owner" }],
  });
  // A Correction can add the line to a closure saved without one, and closures without a result take it too.
  expect(await api.changeRequestOutcome(context(blank, 2), { ...fix, correction: "Added later" })).toHaveProperty(
    "success",
    true,
  );
  expect(
    await api.changeRequestOutcome(context(rolledBack, 2), { ...fix, correction: "Test on every browser first" }),
  ).toHaveProperty("success", true);
});
it("#279: a correction offers only the parts the closure has: no Guardrails when none were agreed", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-28T00:00:00Z");
  const plain = await fixture({ impact: { ...conversion, guardrails: [] } });
  await api.changeRequestOutcome(context(plain, 1), { ...measured, guardrails: [] });
  const fix = { kind: "correction", field: "guardrails", correction: "Error rate was 2.6%", reason: "Wrong export" };
  expect(await api.changeRequestOutcome(context(plain, 2), fix)).toEqual({
    error: "Choose a part of this closure to correct.",
  });
  const guarded = await fixture();
  await api.changeRequestOutcome(context(guarded, 1), measured);
  expect(await api.changeRequestOutcome(context(guarded, 2), fix)).toEqual({ success: true, revision: 3 });
});
