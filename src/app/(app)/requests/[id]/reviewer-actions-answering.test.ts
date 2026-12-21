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

it("a Reviewer who becomes a Viewer, or holds a role Lane doesn't know, can no longer answer", async () => {
  const id = await freshRequest();
  await add(id, [member(designer), member(developer)]);
  const api = await import("./reviewer-actions");
  const [first, second] = await reviewersOf(id);
  await addMembers(orgId, { [designer]: "owner" });
  as(designer, null);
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

async function notificationsFor(id: string) {
  return connection`select user_id, type::text, actor_id, detail from notifications where request_id=${id} order by created_at, user_id`;
}

// #622: Looks good tells the Requester and whoever asked; a Concern is stored only for whoever asked when that isn't
// the Requester, whose Concern is a Needs-you item worked out from the answer.
it("an answer tells whoever added that reviewer, and Looks good tells the Requester too", async () => {
  const id = await freshRequest();
  await add(id, [member(developer)], designer);
  await add(id, [member(other)]);
  await connection`delete from notifications where request_id=${id}`;
  expect(await answer(id, developer, "looks_good")).toMatchObject({ success: true });
  expect(await answer(id, other, "concern", "The empty state is missing")).toMatchObject({ success: true });
  expect(await answer(id, developer, "concern", "Copy is unclear")).toMatchObject({ success: true });
  expect(await notificationsFor(id)).toEqual([
    { user_id: designer, type: "review_looks_good", actor_id: developer, detail: null },
    { user_id: owner, type: "review_looks_good", actor_id: developer, detail: null },
    { user_id: designer, type: "review_concern", actor_id: developer, detail: "Copy is unclear" },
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
