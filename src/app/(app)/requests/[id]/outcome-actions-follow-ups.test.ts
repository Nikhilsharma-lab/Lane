import { setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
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
it("creates linked follow-ups after release with copied context and unanswered reviewers, leaving the original obligation intact", async () => {
  const api = await import("./outcome-actions");
  await at("2026-10-24T00:00:00Z");
  const unreleased = await fixture({ released: false });
  expect(await api.createFollowUpRequest(context(unreleased, 0), { reason: "Too early" })).toEqual({
    error: "Opens once the work is released.",
  });
  const id = await fixture();
  const review = (userId: string, decision: object) => ({
    id: randomUUID(),
    nominee: { kind: "member", userId },
    displayNameAtSelection: userId,
    addedBy: "outcome_owner",
    note: "Can we build this?",
    decision: { actorId: userId, at: "2026-10-20T00:00:00.000Z", ...decision },
  });
  await connection`insert into request_agreements(request_id,org_id,reviewers) values (${id},${orgId},${connection.json([review("outcome_designer", { kind: "looks_good", reason: "" }), review("outcome_developer", { kind: "concern", reason: "API not ready" })])})`;
  const [before] =
    await connection`select release_state,agreement_revision,outcome_closure,exception_closure,updated_at from requests where id=${id}`;
  session.role = "viewer";
  expect(await api.createFollowUpRequest(context(id, 1), { reason: "Viewer" })).toHaveProperty("error");
  session.role = "member";
  session.userId = "outcome_designer";
  expect(await api.createFollowUpRequest(context(id, 1), { reason: "" })).toHaveProperty("error");
  const ctx = context(id, 1);
  const results = await Promise.all([
    api.createFollowUpRequest(ctx, { reason: "Mobile checkout needs the same fix" }),
    api.createFollowUpRequest(ctx, { reason: "Mobile checkout needs the same fix" }),
  ]);
  expect(results[0]).toMatchObject({ success: true });
  expect(results[1]).toEqual(results[0]);
  if (!("followUpId" in results[0])) throw Error("missing follow-up");
  const followUpId = results[0].followUpId;
  // A second, different follow-up is allowed; the original keeps every saved fact.
  expect(
    await api.createFollowUpRequest(context(id, 1), { reason: "Refund flow found in measurement" }),
  ).toHaveProperty("success", true);
  const [after] =
    await connection`select release_state,agreement_revision,outcome_closure,exception_closure,updated_at from requests where id=${id}`;
  expect(after).toEqual(before);
  const [follow] =
    await connection`select r.title,r.created_by,r.status,r.follow_up_of,r.expected_impact,a.reviewers from requests r join request_agreements a on a.request_id=r.id where r.id=${followUpId}`;
  expect(follow).toMatchObject({
    title: "Checkout problem",
    created_by: "outcome_designer",
    status: "open",
    follow_up_of: id,
    expected_impact: { primary: { target: 80 } },
  });
  // The follow-up's creator is left out; everyone else is asked again, with no answer carried over.
  expect(follow.reviewers).toEqual([
    {
      id: expect.any(String),
      nominee: { kind: "member", userId: "outcome_developer" },
      displayNameAtSelection: "outcome_developer",
      addedBy: "outcome_designer",
      note: "",
      decision: null,
    },
  ]);
  // Each carried-over reviewer is asked to review the follow-up, once despite the duplicate submit; the creator is not told about their own action.
  expect(
    await connection`select user_id,type::text,actor_id,detail from notifications where request_id=${followUpId}`,
  ).toEqual([{ user_id: "outcome_developer", type: "review_requested", actor_id: "outcome_designer", detail: null }]);
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({
    state: "measuring",
    followUps: [
      { reason: "Mobile checkout needs the same fix", createdBy: "outcome_designer" },
      { reason: "Refund flow found in measurement" },
    ],
  });
  expect(await api.readRequestOutcome(followUpId, { orgId })).toMatchObject({
    followUpOf: { id, title: "Checkout problem" },
    state: "not_started",
  });
  // Closed originals take follow-ups too, without reopening.
  await at("2026-10-28T00:00:00Z");
  session.userId = "outcome_owner";
  await api.changeRequestOutcome(context(id, 1), measured);
  session.userId = "outcome_pm";
  expect(await api.createFollowUpRequest(context(id, 2), { reason: "Next iteration" })).toHaveProperty("success", true);
  expect(await api.readRequestOutcome(id, { orgId })).toMatchObject({ state: "closed" });
});
