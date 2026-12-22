import { readPart } from "@/test/request-part-route";
import { setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import {
  contextFor,
  designer,
  developer,
  viewer,
  member,
  orgId,
  other,
  owner,
  roles,
  users,
} from "./reviewer-actions-fixtures";
const session = vi.hoisted(
  (): Session => ({
    userId: "agreement_owner",
    orgId: "org_agreement",
    role: "member",
  }),
);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
const connection = postgres(requireTestDatabase(process.env.DATABASE_URL).url, {
  max: 6,
  prepare: false,
});
const as = (userId: string, role: Session["role"] = "member") => {
  session.userId = userId;
  session.role = role;
};
async function freshRequest() {
  const [row] =
    await connection`insert into requests(org_id,title,description,created_by) values (${orgId},'Checkout problem','People cannot complete checkout',${owner}) returning id`;
  return row.id as string;
}
async function revisionOf(id: string) {
  const [row] = await connection`select agreement_revision from requests where id=${id}`;
  return row.agreement_revision as number;
}
async function reviewersOf(id: string) {
  const [row] = await connection`select reviewers from request_agreements where request_id=${id}`;
  return (row?.reviewers ?? []) as {
    id: string;
    nominee: { kind: string; userId?: string };
    decision: null | { kind: string; reason: string };
  }[];
}
async function add(id: string, nominees: unknown[], userId = owner, role: Session["role"] = "member") {
  const api = await import("./reviewer-actions");
  as(userId, role);
  const result = await api.addReviewers(contextFor(id, await revisionOf(id)), { nominees, note: "" });
  as(owner);
  return result;
}
async function answer(id: string, userId: string, kind: "looks_good" | "concern", reason = "") {
  const api = await import("./reviewer-actions");
  const reviewer = (await reviewersOf(id)).find((r) => r.nominee.userId === userId);
  as(userId);
  const result = await api.answerReview(contextFor(id, await revisionOf(id)), {
    reviewerId: reviewer?.id ?? randomUUID(),
    kind,
    reason,
  });
  as(owner);
  return result;
}
beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${orgId},'Agreement test','agreement-test') on conflict do nothing`;
  for (const [i, id] of users.entries())
    await connection`insert into profiles(id,full_name,email,role) values (${id},${id},${id + "@example.test"},${["pm", "designer", "developer", "designer", "pm", "pm"][i]}) on conflict do nothing`;
});
beforeEach(async () => {
  await connection`update profiles set full_name = id where id = any(${users})`;
  await setMembers(orgId, roles);
});
afterEach(() => {
  as(owner);
  session.orgId = orgId;
});
afterAll(() => connection.end());

it("the requester or an admin removes a reviewer; nobody else can", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  const [first, second] = await reviewersOf(id);
  as(designer);
  expect(await api.removeReviewer(contextFor(id, await revisionOf(id)), { reviewerId: second.id })).toEqual({
    error: "Only the Requester or a workspace admin can remove a reviewer.",
  });
  as(owner);
  expect(await api.removeReviewer(contextFor(id, await revisionOf(id)), { reviewerId: first.id })).toMatchObject({
    success: true,
  });
  as(other, "admin");
  expect(await api.removeReviewer(contextFor(id, await revisionOf(id)), { reviewerId: second.id })).toMatchObject({
    success: true,
  });
  expect(await reviewersOf(id)).toEqual([]);
});

it("pickup succeeds with an open concern and an unanswered review; afterwards nothing about reviews changes", async () => {
  const api = await import("./reviewer-actions");
  const lifecycle = await import("./actions");
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  await answer(id, developer, "concern", "The API cannot do this yet");
  as(other);
  expect(await lifecycle.pickUpRequest(id, { orgId })).toEqual({ success: true });
  const [designerReview] = await reviewersOf(id);
  expect(await add(id, [member(other)])).toEqual({ error: "Work has started. Reviews can no longer change." });
  expect(await answer(id, designer, "looks_good")).toEqual({
    error: "Work has started. Reviews can no longer change.",
  });
  as(owner);
  expect(await api.removeReviewer(contextFor(id, await revisionOf(id)), { reviewerId: designerReview.id })).toEqual({
    error: "Work has started. Reviews can no longer change.",
  });
  expect(await readPart("reviews", id, orgId)).toMatchObject({
    open: false,
    canAdd: false,
    canRemove: false,
    reviewers: [{ decision: null, canAnswer: false }, { decision: { kind: "concern" } }],
  });

  const bulk = await freshRequest();
  await add(bulk, [member(designer)]);
  expect((await lifecycle.pickUpRequests([bulk], { orgId })).moved).toEqual([bulk]);
});

it("the requester or an admin deletes an Open Request with its reviews; nobody deletes started work", async () => {
  const lifecycle = await import("./actions");
  const id = await freshRequest();
  await add(id, [member(designer)]);
  await answer(id, designer, "looks_good");
  await connection`insert into comments(request_id,author_id,body) values (${id},${designer},'Looks good')`;
  as(designer);
  expect(await lifecycle.deleteRequest(id, { orgId })).toHaveProperty("error");
  as(viewer, "viewer");
  expect(await lifecycle.deleteRequest(id, { orgId })).toHaveProperty("error");
  as(owner);
  expect(await lifecycle.deleteRequest(id, { orgId })).toEqual({ success: true });
  const [left] =
    await connection`select (select count(*) from requests where id=${id})::int requests, (select count(*) from comments where request_id=${id})::int comments, (select count(*) from request_agreements where request_id=${id})::int agreements, (select count(*) from request_agreement_events where request_id=${id})::int events`;
  expect(left).toEqual({ requests: 0, comments: 0, agreements: 0, events: 0 });

  const byAdmin = await freshRequest();
  as(other, "admin");
  expect(await lifecycle.deleteRequest(byAdmin, { orgId })).toEqual({ success: true });

  const started = await freshRequest();
  expect(await lifecycle.pickUpRequest(started, { orgId })).toEqual({ success: true });
  expect(await lifecycle.deleteRequest(started, { orgId })).toHaveProperty("error");
});

async function notificationsFor(id: string) {
  return connection`select user_id, type::text, actor_id, detail from notifications where request_id=${id} order by created_at, user_id`;
}

it("#279: Undo puts a removed reviewer back exactly, note and answer, in their place, telling nobody", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  as(owner);
  expect(
    await api.addReviewers(contextFor(id, 0), {
      nominees: [member(designer), member(developer), member(other)],
      note: "Is the API ready?",
    }),
  ).toMatchObject({ success: true });
  await answer(id, developer, "concern", "The API cannot do this yet");
  const saved = await reviewersOf(id);
  await connection`delete from notifications where request_id=${id}`;
  const removed = await api.removeReviewer(contextFor(id, await revisionOf(id)), { reviewerId: saved[1].id });
  expect(removed).toMatchObject({ success: true });
  const revision = (removed as { revision: number }).revision;
  const undo = contextFor(id, revision);
  expect(await api.restoreReviewer(undo, { reviewerId: saved[1].id })).toEqual({
    success: true,
    revision: revision + 1,
  });
  // A lost response replays; nothing is put back twice.
  expect(await api.restoreReviewer(undo, { reviewerId: saved[1].id })).toEqual({
    success: true,
    revision: revision + 1,
  });
  expect(await reviewersOf(id)).toEqual(saved);
  expect(await notificationsFor(id)).toEqual([]);
  as(developer);
  expect(await readPart("reviews", id, orgId)).toMatchObject({
    reviewers: [
      { id: saved[0].id },
      {
        id: saved[1].id,
        note: "Is the API ready?",
        decision: { kind: "concern", reason: "The API cannot do this yet" },
        canAnswer: true,
      },
      { id: saved[2].id },
    ],
  });
});

it("#279: Undo only works while nothing else changed, only for whoever removed, and only while the Request is Open", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  const [first, second] = await reviewersOf(id);
  const removed = (await api.removeReviewer(contextFor(id, await revisionOf(id)), { reviewerId: first.id })) as {
    revision: number;
  };
  // Someone else's change in between: the list is no longer the one the removal left.
  await answer(id, developer, "looks_good");
  expect(await api.restoreReviewer(contextFor(id, await revisionOf(id)), { reviewerId: first.id })).toEqual({
    error: "The reviewers changed since. Add them again instead.",
  });
  expect(await api.restoreReviewer(contextFor(id, removed.revision), { reviewerId: first.id })).toEqual({
    error: "Request changed. Reload before trying again.",
  });
  // Another admin can't undo someone else's removal; a reviewer who wasn't the one removed can't come back.
  const again = (await api.removeReviewer(contextFor(id, await revisionOf(id)), { reviewerId: second.id })) as {
    revision: number;
  };
  // A Member who is neither the Requester nor an admin is told what they can't do: undo the removal.
  as(designer);
  expect(await api.restoreReviewer(contextFor(id, again.revision), { reviewerId: second.id })).toEqual({
    error: "Only the Requester or a workspace admin can undo removing a reviewer.",
  });
  as(other, "admin");
  expect(await api.restoreReviewer(contextFor(id, again.revision), { reviewerId: second.id })).toEqual({
    error: "The reviewers changed since. Add them again instead.",
  });
  as(owner);
  expect(await api.restoreReviewer(contextFor(id, again.revision), { reviewerId: first.id })).toEqual({
    error: "The reviewers changed since. Add them again instead.",
  });
  expect(await api.restoreReviewer(contextFor(id, again.revision), { reviewerId: "not-a-reviewer" })).toEqual({
    error: "Choose a reviewer to put back.",
  });
  expect(await reviewersOf(id)).toEqual([]);
  // Picked up: reviews are a record.
  await connection`update requests set status='in_progress', assigned_to=${owner} where id=${id}`;
  expect(await api.restoreReviewer(contextFor(id, await revisionOf(id)), { reviewerId: second.id })).toEqual({
    error: "Work has started. Reviews can no longer change.",
  });
});
