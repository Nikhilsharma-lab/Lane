import { addMembers, removeMember, setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import {
  contextFor,
  designer,
  developer,
  guest,
  member,
  orgId,
  other,
  owner,
  roles,
  users,
  viewer,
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
const invite = {
  kind: "invitation",
  invitationId: "inv_agreement",
  email: "invited@example.test",
};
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

it("a member adds reviewers; everyone sees them with their profile role and no answers yet", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  expect(await add(id, [member(designer), member(developer)])).toMatchObject({ success: true, revision: 1 });
  as(other);
  const view = await api.readReviews(id, { orgId });
  expect(view).toMatchObject({
    open: true,
    canAdd: true,
    canInvite: false,
    canRemove: false,
    reviewers: [
      { name: "agreement_design", role: "Designer", active: true, decision: null, canAnswer: false },
      { name: "agreement_dev", role: "Developer", active: true, decision: null, canAnswer: false },
    ],
  });
});

it("only Admins and Members can be Reviewers: Guests, Viewers, email addresses and pending invitations are refused", async () => {
  const id = await freshRequest();
  const PAID_SEATS_ONLY = { error: "Only Admins and Members can be Reviewers." };
  for (const role of ["member", "admin"] as const) {
    expect(await add(id, [member(guest)], other, role)).toEqual(PAID_SEATS_ONLY);
    expect(await add(id, [member(viewer)], other, role)).toEqual(PAID_SEATS_ONLY);
    expect(await add(id, [invite], other, role)).toEqual(PAID_SEATS_ONLY);
    expect(await add(id, [{ kind: "email", email: "someone@example.test" }], other, role)).toEqual(PAID_SEATS_ONLY);
    expect(await add(id, ["someone@example.test"], other, role)).toEqual(PAID_SEATS_ONLY);
    expect(await add(id, [member(developer), invite], other, role)).toEqual(PAID_SEATS_ONLY);
  }
  await removeMember(orgId, developer);
  expect(await add(id, [member(developer)], other)).toEqual(PAID_SEATS_ONLY);
  expect(await reviewersOf(id)).toEqual([]);
  await addMembers(orgId, { [developer]: "admin" });
  expect(await add(id, [member(developer)], other)).toMatchObject({ success: true });
  expect(await add(id, [member(designer)], other, "admin")).toMatchObject({ success: true });
  expect((await reviewersOf(id)).map((r) => r.nominee)).toEqual([member(developer), member(designer)]);
});

it("the picker offers only Admins and Members, never Guests, Viewers or pending invitations", async () => {
  const api = await import("./reviewer-actions");
  await addMembers(orgId, { [other]: "admin" });
  for (const role of ["member", "admin"] as const) {
    as(designer, role);
    const loaded = await api.loadReviewerPeople({ orgId });
    if ("error" in loaded) throw new Error(loaded.error);
    expect(loaded.canInvite).toBe(role === "admin");
    expect(loaded.people).toHaveLength(4);
    expect(loaded.people).toEqual(
      expect.arrayContaining(
        [owner, designer, developer, other].map((userId) =>
          expect.objectContaining({ nominee: member(userId), name: userId }),
        ),
      ),
    );
  }
  as(guest, "guest");
  expect(await api.loadReviewerPeople({ orgId })).toHaveProperty("error");
});

it("the person adding and the requester can't be added, nor anyone twice; Guests and Viewers can't add", async () => {
  const id = await freshRequest();
  expect(await add(id, [member(designer)], designer)).toEqual({ error: "You can’t add yourself as a reviewer." });
  expect(await add(id, [member(owner)], designer)).toEqual({ error: "The Requester can’t review their own Request." });
  expect(await add(id, [member(developer)], guest, "guest")).toHaveProperty("error");
  expect(await add(id, [member(developer)], viewer, "viewer")).toHaveProperty("error");
  expect(await reviewersOf(id)).toEqual([]);
  expect(await add(id, [member(developer)], designer)).toMatchObject({ success: true });
  expect(await add(id, [member(developer)], other)).toEqual({ error: "agreement_dev is already a reviewer." });
  expect((await reviewersOf(id)).map((r) => r.nominee)).toEqual([member(developer)]);
});

it("a member row with a role Lane doesn't know gives nothing: no change, no pickup, no answer, no place in the picker", async () => {
  const api = await import("./reviewer-actions");
  const { pickUpRequest } = await import("./actions");
  const id = await freshRequest();
  await add(id, [member(designer)]);
  await addMembers(orgId, { [designer]: "owner", [developer]: "org:admin" });
  expect(await add(id, [member(other)], developer, "admin")).toEqual({
    error: "Your workspace membership is no longer active.",
  });
  expect(await add(id, [member(developer)], other)).toEqual({ error: "Only Admins and Members can be Reviewers." });
  expect(await answer(id, designer, "looks_good")).toEqual({ error: "Your workspace membership is no longer active." });
  as(developer);
  expect(await pickUpRequest(id, { orgId })).toEqual({
    error: "Couldn’t verify active workspace membership. Try again.",
  });
  as(owner);
  expect(await api.readReviews(id, { orgId })).toMatchObject({ reviewers: [{ active: false, decision: null }] });
  const loaded = await api.loadReviewerPeople({ orgId });
  if ("error" in loaded) throw new Error(loaded.error);
  expect(loaded.people.map((person) => person.nominee.userId).sort()).toEqual([other, owner].sort());
});

it("a Request holds at most twenty reviewers", async () => {
  const id = await freshRequest();
  const many = Array.from({ length: 21 }, (_, i) => `agreement_many_${i}`);
  await addMembers(orgId, Object.fromEntries(many.map((userId) => [userId, "member"])));
  expect(await add(id, many.slice(0, 20).map(member))).toMatchObject({ success: true });
  expect(await add(id, [member(many[20])])).toEqual({ error: "A Request can have at most 20 reviewers." });
  expect(await reviewersOf(id)).toHaveLength(20);
});

async function notificationsFor(id: string) {
  return connection`select user_id, type::text, actor_id, detail from notifications where request_id=${id} order by created_at, user_id`;
}

it("adding reviewers asks each of them, with the optional question on their row and in the notification", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  as(designer);
  const question = "Can we build this with the current API?";
  expect(
    await api.addReviewers(contextFor(id, 0), { nominees: [member(developer), member(other)], note: question }),
  ).toMatchObject({ success: true });
  expect(await api.addReviewers(contextFor(id, 1), { nominees: [member(guest)], note: "x".repeat(501) })).toEqual({
    error: "Choose people to review.",
  });
  expect(await notificationsFor(id)).toEqual([
    { user_id: developer, type: "review_requested", actor_id: designer, detail: question },
    { user_id: other, type: "review_requested", actor_id: designer, detail: question },
  ]);
  as(developer);
  expect(await api.readReviews(id, { orgId })).toMatchObject({
    reviewers: [{ name: "agreement_dev", note: question }, { note: question }],
  });
  const plain = await freshRequest();
  expect(await add(plain, [member(designer)])).toMatchObject({ success: true });
  expect(await notificationsFor(plain)).toEqual([
    { user_id: designer, type: "review_requested", actor_id: owner, detail: null },
  ]);
});

// #266: these rules moved from request-reviewer-rules.ts to request-reviewer-schemas.ts so the Requests list's
// browser code no longer carries the form-checking library. The actions refuse exactly what they refused before.
it("malformed review changes are refused as before and change nothing", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  expect(await add(id, [member(designer)])).toMatchObject({ success: true });
  const [reviewer] = await reviewersOf(id);
  const revision = await revisionOf(id);
  const context = () => contextFor(id, revision);

  // The change context: a Request id that isn't one, a negative revision, an extra field.
  expect(
    await api.addReviewers({ ...context(), requestId: "not-a-request" }, { nominees: [member(developer)], note: "" }),
  ).toEqual({ error: "Invalid review action." });
  expect(
    await api.addReviewers({ ...context(), expectedRevision: -1 }, { nominees: [member(developer)], note: "" }),
  ).toEqual({ error: "Invalid review action." });
  expect(
    await api.addReviewers({ ...context(), extra: true } as ReturnType<typeof context>, {
      nominees: [member(developer)],
      note: "",
    }),
  ).toEqual({ error: "Invalid review action." });
  // Adding: nobody picked, an extra field, a note over 500 characters.
  expect(await api.addReviewers(context(), { nominees: [], note: "" })).toEqual({ error: "Choose people to review." });
  expect(await api.addReviewers(context(), { nominees: [member(developer)], note: "", extra: true })).toEqual({
    error: "Choose people to review.",
  });
  expect(await api.addReviewers(context(), { nominees: [member(developer)], note: "x".repeat(501) })).toEqual({
    error: "Choose people to review.",
  });
  // Removing: a reviewer id that isn't one.
  expect(await api.removeReviewer(context(), { reviewerId: "not-a-reviewer" })).toEqual({
    error: "Choose a reviewer to remove.",
  });
  // Answering: an unknown answer, a reason over 4000 characters.
  as(designer);
  expect(await api.answerReview(context(), { reviewerId: reviewer.id, kind: "maybe", reason: "" })).toEqual({
    error: "Invalid review answer.",
  });
  expect(
    await api.answerReview(context(), { reviewerId: reviewer.id, kind: "concern", reason: "x".repeat(4001) }),
  ).toEqual({ error: "Invalid review answer." });
  as(owner);

  expect(await revisionOf(id)).toBe(revision);
  expect((await reviewersOf(id)).map((r) => [r.nominee.userId, r.decision])).toEqual([[designer, null]]);
});
