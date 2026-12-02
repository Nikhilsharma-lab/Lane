import { addMembers, removeMember, setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
const session = vi.hoisted(
  (): Session => ({
    userId: "agreement_owner",
    orgId: "org_agreement",
    role: "member",
  }),
);
const users = [
  "agreement_owner",
  "agreement_design",
  "agreement_dev",
  "agreement_other",
  "agreement_guest",
  "agreement_viewer",
];
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));
const connection = postgres(requireTestDatabase(process.env.DATABASE_URL).url, {
  max: 6,
  prepare: false,
});
const orgId = "org_agreement";
const [owner, designer, developer, other, guest, viewer] = users;
/** Everyone's role to start with; a person without a member row has left the workspace. */
const roles = Object.fromEntries(users.map((id) => [id, id === guest ? "guest" : id === viewer ? "viewer" : "member"]));
const member = (userId: string) => ({ kind: "member", userId });
const invite = {
  kind: "invitation",
  invitationId: "inv_agreement",
  email: "invited@example.test",
};
const contextFor = (requestId: string, expectedRevision: number) => ({
  orgId,
  requestId,
  expectedRevision,
  operationId: randomUUID(),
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
  await connection`insert into organizations(id,name,slug) values (${orgId},'Agreement test','agreement-test')`;
  for (const [i, id] of users.entries())
    await connection`insert into profiles(id,full_name,email,role) values (${id},${id},${id + "@example.test"},${["pm", "designer", "developer", "designer", "pm", "pm"][i]})`;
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

it("a Reviewer who becomes a Guest or Viewer can no longer answer", async () => {
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  const api = await import("./reviewer-actions");
  const [first, second] = await reviewersOf(id);
  await addMembers(orgId, { [designer]: "guest" });
  as(designer, "guest");
  expect(
    await api.answerReview(contextFor(id, await revisionOf(id)), {
      reviewerId: first.id,
      kind: "looks_good",
      reason: "",
    }),
  ).toHaveProperty("error");
  await addMembers(orgId, { [developer]: "viewer" });
  as(developer, "viewer");
  expect(
    await api.answerReview(contextFor(id, await revisionOf(id)), {
      reviewerId: second.id,
      kind: "looks_good",
      reason: "",
    }),
  ).toHaveProperty("error");
  expect((await reviewersOf(id)).map((r) => r.decision)).toEqual([null, null]);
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

it("only the named reviewer answers; a concern needs a reason; they can change their answer", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  const [first] = await reviewersOf(id);
  as(developer);
  expect(
    await api.answerReview(contextFor(id, await revisionOf(id)), {
      reviewerId: first.id,
      kind: "looks_good",
      reason: "",
    }),
  ).toEqual({ error: "Only the named reviewer can answer." });
  expect(await answer(id, developer, "concern", " ")).toEqual({ error: "Say what concerns you." });
  expect(await answer(id, developer, "concern", "The API cannot do this yet")).toMatchObject({ success: true });
  expect(await answer(id, designer, "looks_good")).toMatchObject({ success: true });
  expect((await reviewersOf(id)).map((r) => r.decision)).toEqual([
    expect.objectContaining({ kind: "looks_good", reason: "" }),
    expect.objectContaining({ kind: "concern", reason: "The API cannot do this yet" }),
  ]);
  expect(await answer(id, developer, "looks_good")).toMatchObject({ success: true });
  expect(await answer(id, designer, "concern", "Missing the empty state")).toMatchObject({ success: true });
  expect((await reviewersOf(id)).map((r) => r.decision?.kind)).toEqual(["concern", "looks_good"]);
  as(designer);
  expect(await api.readReviews(id, { orgId })).toMatchObject({
    reviewers: [{ canAnswer: true }, { canAnswer: false }],
  });
});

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

it("a reviewer who left stays listed, greyed out, and a retried answer replays", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  await add(id, [member(designer)]);
  const [reviewer] = await reviewersOf(id);
  as(designer);
  const context = contextFor(id, await revisionOf(id));
  const input = { reviewerId: reviewer.id, kind: "looks_good", reason: "" };
  const first = await api.answerReview(context, input);
  expect(first).toMatchObject({ success: true });
  expect(await api.answerReview(context, input)).toEqual(first);
  expect(await api.answerReview(context, { ...input, kind: "concern", reason: "x" })).toHaveProperty("error");
  await removeMember(orgId, designer);
  as(owner);
  expect(await api.readReviews(id, { orgId })).toMatchObject({
    reviewers: [{ name: "agreement_design", active: false, canAnswer: false }],
  });
});

it("a reviewer who left no longer counts: the list, detail and panel agree nothing is outstanding", async () => {
  const { loadRequestList, loadRequestDetail } = await import("@/lib/data/requests");
  const api = await import("./reviewer-actions");
  const { reviewStateOf } = await import("@/lib/request-reviewer-rules");
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  await answer(id, designer, "concern", "No API yet.");
  const auth = { userId: owner, orgId, role: "member" as const };
  const listed = async () => (await loadRequestList(auth)).rows.find((row) => row.id === id)?.reviewState;
  const panel = async () => {
    const view = await api.readReviews(id, { orgId });
    if ("error" in view) throw new Error(view.error);
    return reviewStateOf(view.reviewers.map((r) => ({ ...r, counts: r.active })));
  };
  expect(await listed()).toEqual({ concerns: [{ name: "agreement_design", reason: "No API yet." }], unanswered: 1 });
  await removeMember(orgId, designer);
  await removeMember(orgId, developer);
  expect(await listed()).toBeNull();
  expect((await loadRequestDetail(auth, id))?.request.reviewState).toBeNull();
  expect(await panel()).toBeNull();
});

it("B6: reviewers are named by their sign-in name now, in the panel, the list, detail and the Edit warning; the name saved at pick time only once they've left", async () => {
  const { loadRequestList, loadRequestDetail } = await import("@/lib/data/requests");
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  await answer(id, designer, "concern", "No API yet.");
  await answer(id, developer, "looks_good");
  await connection`update profiles set full_name = ${"Dana Reyes"} where id = ${designer}`;
  await connection`update profiles set full_name = ${"Dev Patel"} where id = ${developer}`;
  const auth = { userId: owner, orgId, role: "member" as const };
  const named = async () => ({
    panel: await api.readReviews(id, { orgId }),
    listed: (await loadRequestList(auth)).rows.find((row) => row.id === id)?.reviewState,
    detail: (await loadRequestDetail(auth, id))?.request,
  });
  let now = await named();
  expect(now.panel).toMatchObject({ reviewers: [{ name: "Dana Reyes" }, { name: "Dev Patel" }] });
  expect(now.listed).toEqual({ concerns: [{ name: "Dana Reyes", reason: "No API yet." }], unanswered: 0 });
  expect(now.detail?.reviewState).toEqual({ concerns: [{ name: "Dana Reyes", reason: "No API yet." }], unanswered: 0 });
  expect(now.detail?.answeredReviews).toEqual({ concerns: ["Dana Reyes"], others: 1 });
  // Someone who left the workspace keeps the name saved when they were picked.
  await removeMember(orgId, designer);
  now = await named();
  expect(now.panel).toMatchObject({ reviewers: [{ name: "agreement_design", active: false }, { name: "Dev Patel" }] });
  expect(now.detail?.answeredReviews).toEqual({ concerns: ["agreement_design"], others: 1 });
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
  expect(await api.readReviews(id, { orgId })).toMatchObject({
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
  as(guest, "guest");
  expect(await lifecycle.deleteRequest(id, { orgId })).toEqual({ error: "Not found" });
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

it("an answer tells whoever added that reviewer: looks good, or the concern with its reason", async () => {
  const id = await freshRequest();
  await add(id, [member(developer)], designer);
  await add(id, [member(other)]);
  await connection`delete from notifications where request_id=${id}`;
  expect(await answer(id, developer, "looks_good")).toMatchObject({ success: true });
  expect(await answer(id, other, "concern", "The empty state is missing")).toMatchObject({ success: true });
  expect(await notificationsFor(id)).toEqual([
    { user_id: designer, type: "review_looks_good", actor_id: developer, detail: null },
    { user_id: owner, type: "review_concern", actor_id: other, detail: "The empty state is missing" },
  ]);
});

const editValues = (change: Record<string, unknown> = {}) => ({
  title: "Checkout problem",
  description: "People cannot complete checkout",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
  labelKeys: [] as string[],
  projectId: null,
  requestType: null,
  priority: "none",
  expectedImpact: null,
  reframedProblem: null,
  extractedSolution: null,
  ...change,
});
async function edit(id: string, change: Record<string, unknown>, before: Record<string, unknown> = {}) {
  const { saveRequestEdits } = await import("./edit-actions");
  const { requestEditSnapshot } = await import("@/lib/request-edit");
  return saveRequestEdits(
    id,
    { snapshot: requestEditSnapshot(editValues(before) as never), changes: editValues({ ...before, ...change }) },
    { orgId },
  );
}

it("editing what an Open Request says resets every answer and tells reviewers who had answered, naming the editor", async () => {
  const api = await import("./reviewer-actions");
  const id = await freshRequest();
  await add(id, [member(designer), member(developer), member(other)]);
  await answer(id, designer, "looks_good");
  await answer(id, developer, "concern", "Too vague");
  await connection`delete from notifications where request_id=${id}`;
  const revision = await revisionOf(id);
  as(owner);
  expect(await edit(id, { desiredChange: "People finish checkout" })).toEqual({ success: true });
  expect((await reviewersOf(id)).map((r) => r.decision)).toEqual([null, null, null]);
  expect(await revisionOf(id)).toBe(revision + 1);
  expect(await notificationsFor(id)).toEqual([
    { user_id: designer, type: "review_reset", actor_id: owner, detail: null },
    { user_id: developer, type: "review_reset", actor_id: owner, detail: null },
  ]);
  // The reviewers' screens reload at the new revision and can answer again.
  as(designer);
  expect(
    await api.answerReview(contextFor(id, revision + 1), {
      reviewerId: (await reviewersOf(id))[0].id,
      kind: "looks_good",
      reason: "",
    }),
  ).toMatchObject({ success: true });
});

it("a priority change leaves answers alone, from the priority control or the edit form", async () => {
  const lifecycle = await import("./actions");
  const id = await freshRequest();
  await add(id, [member(designer)]);
  await answer(id, designer, "looks_good");
  await connection`delete from notifications where request_id=${id}`;
  const revision = await revisionOf(id);
  as(owner);
  expect(await lifecycle.setRequestPriority(id, "urgent", { orgId })).toMatchObject({ success: true });
  expect(await edit(id, { priority: "low" }, { priority: "urgent" })).toEqual({ success: true });
  expect((await reviewersOf(id))[0].decision).toMatchObject({ kind: "looks_good" });
  expect(await revisionOf(id)).toBe(revision);
  expect(await notificationsFor(id)).toEqual([]);
});

it("an admin who edits is named, and is not told about their own edit", async () => {
  const id = await freshRequest();
  await add(id, [member(designer), member(other)]);
  await answer(id, designer, "looks_good");
  await answer(id, other, "looks_good");
  await connection`delete from notifications where request_id=${id}`;
  as(other, "admin");
  expect(await edit(id, { uncertainty: "Unsure about mobile" })).toEqual({ success: true });
  expect(await notificationsFor(id)).toEqual([
    { user_id: designer, type: "review_reset", actor_id: other, detail: null },
  ]);
  expect((await reviewersOf(id)).map((r) => r.decision)).toEqual([null, null]);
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
  expect(await api.readReviews(id, { orgId })).toMatchObject({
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
