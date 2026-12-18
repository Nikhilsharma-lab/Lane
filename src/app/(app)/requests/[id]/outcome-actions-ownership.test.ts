import { removeMember, setMembers } from "@/test/member-fixtures";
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
it("only the Requester closes; handover moves it, and admins, other members, Viewers, former Requesters and foreign workspaces cannot", async () => {
  const api = await import("./outcome-actions");
  const releaseApi = await import("./release-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  session.userId = "outcome_admin";
  session.role = "admin";
  expect(await api.changeRequestOutcome(context(id, 1), measured)).toEqual({
    error: "Only the Requester, outcome_owner, can close this.",
  });
  session.userId = "outcome_pm";
  session.role = "member";
  expect(
    await api.changeRequestOutcome(context(id, 1), {
      kind: "exception",
      reasonCode: "cannot_measure",
      reason: "PM disagrees",
    }),
  ).toEqual({ error: "Only the Requester, outcome_owner, can close this." });
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    requesterName: "outcome_owner",
    actions: {
      close: { allowed: false, reason: "Only the Requester, outcome_owner, can close this." },
      closeWithoutResult: { allowed: false, reason: "Only the Requester, outcome_owner, can close this." },
    },
  });
  session.userId = "outcome_owner";
  session.role = "viewer";
  expect(await api.changeRequestOutcome(context(id, 1), measured)).toHaveProperty("error");
  session.role = "member";
  session.orgId = "org_outcome_foreign";
  expect(await api.changeRequestOutcome({ ...context(id, 1), orgId: session.orgId }, measured)).toHaveProperty("error");
  expect(await api.readRequestOutcome(id, { orgId: session.orgId })).toHaveProperty("error");
  session.orgId = orgId;
  await removeMember(orgId, "outcome_owner");
  expect(await api.changeRequestOutcome(context(id, 1), measured)).toEqual({
    error: "Your workspace membership is no longer active.",
  });
  session.userId = "outcome_admin";
  session.role = "admin";
  expect(
    await releaseApi.changeRequestRelease(context(id, 1), {
      kind: "transfer",
      recipientId: "outcome_next",
      reason: "Owner left",
    }),
  ).toHaveProperty("success", true);
  await setMembers(orgId, roles);
  session.userId = "outcome_owner";
  session.role = "member";
  expect(await api.changeRequestOutcome(context(id, 2), measured)).toEqual({
    error: "Only the Requester, outcome_next, can close this.",
  });
  session.userId = "outcome_next";
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    requesterId: "outcome_next",
    actions: { close: { allowed: true }, closeWithoutResult: { allowed: true }, correctClosure: { allowed: false } },
  });
  expect(await api.changeRequestOutcome(context(id, 2), measured)).toEqual({ success: true, revision: 3 });
  const [row] = await connection`select created_by,outcome_closure from requests where id=${id}`;
  expect(row).toMatchObject({
    created_by: "outcome_owner",
    outcome_closure: { actorId: "outcome_next", ownerId: "outcome_next" },
  });
});
it("serializes ownership transfer against closure: a stale owner never closes after losing authority", async () => {
  const api = await import("./outcome-actions");
  const releaseApi = await import("./release-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  await removeMember(orgId, "outcome_owner");
  session.userId = "outcome_admin";
  session.role = "admin";
  const transfer = releaseApi.changeRequestRelease(context(id, 1), {
    kind: "transfer",
    recipientId: "outcome_next",
    reason: "Owner left",
  });
  session.userId = "outcome_next";
  session.role = "member";
  const close = api.changeRequestOutcome(context(id, 1), measured);
  const [transferred, closed] = await Promise.all([transfer, close]);
  expect(transferred).toHaveProperty("success", true);
  // The recipient's closure either ran before the transfer (not owner) or after it (stale revision); never both authorities.
  expect(closed).toHaveProperty("error");
  expect(await api.changeRequestOutcome(context(id, 2), measured)).toHaveProperty("success", true);
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({ closure: { actorId: "outcome_next" } });
});
it("lets the admin transfer a closed Request after the owner leaves, so the new owner can correct it, but never reopens it", async () => {
  const api = await import("./outcome-actions");
  const releaseApi = await import("./release-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  await api.changeRequestOutcome(context(id, 1), measured);
  await removeMember(orgId, "outcome_owner");
  session.userId = "outcome_admin";
  session.role = "admin";
  expect(await releaseApi.readRequestRelease(id, { orgId })).toMatchObject({
    actions: { handover: { allowed: true }, correctRelease: { allowed: false } },
  });
  expect(
    await releaseApi.changeRequestRelease(context(id, 2), {
      kind: "transfer",
      recipientId: "outcome_next",
      reason: "Owner left after closing",
    }),
  ).toEqual({ success: true, revision: 3 });
  expect(
    await releaseApi.changeRequestRelease(context(id, 3), {
      kind: "release",
      exposureDate: "2026-10-22",
      evidence: "x",
      audienceConfirmed: true,
    }),
  ).toHaveProperty("error");
  session.userId = "outcome_next";
  session.role = "member";
  expect(await releaseApi.readRequestRelease(id, { orgId })).toMatchObject({
    actions: { correctRelease: { allowed: false }, release: { allowed: false } },
  });
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    actions: { correctClosure: { allowed: true }, close: { allowed: false } },
  });
});
it("an owner whose closure locks first keeps it; the concurrent admin transfer is rejected as stale", async () => {
  // The transfer-first ordering is covered above: the former owner then loses closure authority.
  const api = await import("./outcome-actions");
  const releaseApi = await import("./release-actions");
  await at("2026-10-28T00:00:00Z");
  const id = await fixture();
  // The owner's membership check may pass just before they are removed: the roster is read before the Request is locked.
  const close = api.changeRequestOutcome(context(id, 1), {
    kind: "exception",
    reasonCode: "cannot_measure",
    reason: "Owner closing",
  });
  await removeMember(orgId, "outcome_owner");
  session.userId = "outcome_admin";
  session.role = "admin";
  const transfer = releaseApi.changeRequestRelease(context(id, 1), {
    kind: "transfer",
    recipientId: "outcome_next",
    reason: "Owner left",
  });
  const [closed, transferred] = await Promise.all([close, transfer]);
  expect([closed, transferred].filter((r) => "success" in r)).toHaveLength(1);
  const [row] = await connection`select exception_closure,release_state from requests where id=${id}`;
  if ("success" in closed)
    expect(row).toMatchObject({
      exception_closure: { actorId: "outcome_owner", ownerId: "outcome_owner" },
      release_state: { ownerId: "outcome_owner" },
    });
  else expect(row).toMatchObject({ exception_closure: null, release_state: { ownerId: "outcome_next" } });
});
