/**
 * #621 (spec #620): each Request's subscribers, and the activity that reaches them. Driven through the actions people
 * use (filing, commenting, pick up, Done, asking for review, taking a Guest submission on, handover, Subscribe and
 * Unsubscribe) against the real test database. What's asserted is what a person can observe: what their Inbox holds and
 * whether the Request page shows them subscribed.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { addMembers, removeMember, setMembers } from "@/test/member-fixtures";
import { requireTestDatabase } from "@/test/test-database";

const ORG = "org_request_subscriptions";
const ADMIN = "rs_admin";
const REQUESTER = "rs_requester";
const PICKER = "rs_picker";
const TEAMMATE = "rs_teammate";
const VIEWER = "rs_viewer";
const GUEST = "rs_guest";
const ROLES: Record<string, NonNullable<Session["role"]>> = {
  [ADMIN]: "admin",
  [REQUESTER]: "member",
  [PICKER]: "member",
  [TEAMMATE]: "member",
  [VIEWER]: "viewer",
  [GUEST]: "guest",
};
const session = vi.hoisted(
  (): Session => ({ userId: "rs_requester", orgId: "org_request_subscriptions", role: "member" }),
);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ai/triage", () => ({
  triageRequest: async () => ({
    ok: true,
    triage: { classification: "problem", reframedProblem: null, extractedSolution: null },
  }),
}));
vi.mock("@/lib/rate-limit", () => ({ checkAiRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/session", () => ({ readSession: async () => ({ ...session }) }));

const connection = postgres(requireTestDatabase(process.env.DATABASE_URL).url, {
  max: 2,
  prepare: false,
  onnotice: () => {},
});
let roles = { ...ROLES };

beforeAll(async () => {
  await connection`insert into organizations(id,name,slug) values (${ORG},'Request subscriptions','request-subscriptions')`;
  for (const id of Object.keys(ROLES))
    await connection`insert into profiles(id,full_name,email) values (${id},${"Name " + id},${id + "@example.test"})`;
});
beforeEach(async () => {
  vi.stubEnv("TRIAGE_TOKEN_SECRET", "request-subscriptions-test-secret".repeat(3));
  roles = { ...ROLES };
  await setMembers(ORG, roles);
});
afterEach(() => vi.unstubAllEnvs());
// The workspace stays: a handed-over Request's release history can't be deleted, as in the release tests.
afterAll(() => connection.end());

function as(userId: string) {
  session.userId = userId;
  session.orgId = ORG;
  session.role = roles[userId];
}
/** A person's role changes, in the workspace and in their session. */
async function changeRole(userId: string, role: NonNullable<Session["role"]>) {
  roles[userId] = role;
  await addMembers(ORG, { [userId]: role });
}

const draft = {
  title: "Export is hard to find",
  description: "Customers can't find where to export their invoices.",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
};
const prediction = { kind: "no_measurable_impact" as const, reason: "Keeps invoices where people expect them." };

/** Files a Request the way Intake does, as `userId`, optionally asking Reviewers. */
async function file(userId: string, reviewers: string[] = []) {
  const intake = await import("@/app/(app)/intake/actions");
  as(userId);
  const reviewed = await intake.runTriage(
    roles[userId] === "guest" ? draft : { ...draft, expectedImpact: prediction },
    { orgId: ORG },
  );
  if (!reviewed.success) throw new Error(JSON.stringify(reviewed));
  const saved = await intake.saveRequest(
    { token: reviewed.token, editedProblemText: null },
    { orgId: ORG },
    reviewers.length ? { nominees: reviewers.map((id) => ({ kind: "member", userId: id })), note: "" } : undefined,
  );
  if (!saved.success) throw new Error(JSON.stringify(saved));
  return saved.requestId;
}
async function comment(userId: string, requestId: string, body = "A comment") {
  const { addComment } = await import("@/app/(app)/requests/[id]/actions");
  as(userId);
  const form = new FormData();
  form.set("body", body);
  return addComment(requestId, form, { orgId: ORG });
}
async function pickUp(userId: string, requestId: string) {
  const { pickUpRequest } = await import("@/app/(app)/requests/[id]/actions");
  as(userId);
  return pickUpRequest(requestId, { orgId: ORG });
}
async function markDone(userId: string, requestId: string) {
  const actions = await import("@/app/(app)/requests/[id]/actions");
  as(userId);
  return actions.markDone(requestId, { orgId: ORG });
}
const revisionOf = async (requestId: string) =>
  (await connection`select agreement_revision from requests where id = ${requestId}`)[0].agreement_revision as number;
const changeContext = async (requestId: string) => ({
  orgId: ORG,
  requestId,
  expectedRevision: await revisionOf(requestId),
  operationId: randomUUID(),
});
async function askToReview(userId: string, requestId: string, reviewer: string) {
  const { addReviewers } = await import("@/app/(app)/requests/[id]/reviewer-actions");
  as(userId);
  return addReviewers(await changeContext(requestId), {
    nominees: [{ kind: "member", userId: reviewer }],
    note: "",
  });
}
async function takeOn(userId: string, requestId: string) {
  const { takeOnGuestSubmission } = await import("@/app/(app)/requests/[id]/take-on-actions");
  as(userId);
  return takeOnGuestSubmission(await changeContext(requestId));
}
/** An Admin hands the Request to `recipient` (the Requester has lost their paid seat). */
async function handOver(userId: string, requestId: string, recipient: string) {
  const { changeRequestRelease } = await import("@/app/(app)/requests/[id]/release-actions");
  as(userId);
  return changeRequestRelease(await changeContext(requestId), {
    kind: "transfer",
    recipientId: recipient,
    reason: "The Requester moved on",
  });
}
async function choose(userId: string, requestId: string, subscribed: boolean) {
  const { setRequestSubscription } = await import("@/app/(app)/requests/[id]/subscription-actions");
  as(userId);
  return setRequestSubscription(requestId, subscribed, { orgId: ORG });
}

/** Whether the Request page shows `userId` subscribed. */
async function subscribed(userId: string, requestId: string) {
  const { loadRequestDetail } = await import("@/lib/data/requests");
  const detail = await loadRequestDetail({ userId, orgId: ORG, role: roles[userId] }, requestId);
  if (!detail) throw new Error(`${userId} can't see ${requestId}`);
  return detail.request.subscribed;
}
/** The items about `requestId` in `userId`'s Inbox, as "kind by actor", oldest first. */
async function inbox(userId: string, requestId: string) {
  const rows = await connection<{ type: string; actor_id: string }[]>`
    select type::text, actor_id from notifications where user_id = ${userId} and request_id = ${requestId} order by created_at, id`;
  return rows.map((row) => `${row.type} by ${row.actor_id}`);
}
/** Everyone with an item about `requestId` of `kind`. */
async function recipients(requestId: string, kind: string) {
  const rows = await connection<{ user_id: string }[]>`
    select user_id from notifications where request_id = ${requestId} and type = ${kind}::notification_type order by user_id`;
  return rows.map((row) => row.user_id);
}

describe("filing and commenting", () => {
  it("subscribes whoever files a Request, and sends them the comments on it", async () => {
    const id = await file(REQUESTER);
    expect(await subscribed(REQUESTER, id)).toBe(true);
    expect(await comment(TEAMMATE, id)).toMatchObject({ success: true });
    expect(await inbox(REQUESTER, id)).toEqual([`comment_added by ${TEAMMATE}`]);
  });
});

describe("picked up and Done", () => {
  it("subscribes whoever picks a Request up, and sends picked up and Done to the subscribers, never to the person who did it", async () => {
    const id = await file(REQUESTER);
    await comment(TEAMMATE, id);
    expect(await pickUp(PICKER, id)).toMatchObject({ success: true });
    expect(await subscribed(PICKER, id)).toBe(true);
    expect(await recipients(id, "request_picked_up")).toEqual([REQUESTER, TEAMMATE]);
    expect(await markDone(PICKER, id)).toMatchObject({ success: true });
    expect(await recipients(id, "request_done")).toEqual([REQUESTER, TEAMMATE]);
  });

  it("gives each subscriber one item per Request when a page of them is picked up at once", async () => {
    const { pickUpRequests } = await import("@/app/(app)/requests/[id]/actions");
    const ids = [await file(REQUESTER), await file(REQUESTER)];
    await comment(TEAMMATE, ids[0]);
    as(PICKER);
    expect(await pickUpRequests(ids, { orgId: ORG })).toMatchObject({ moved: expect.arrayContaining(ids) });
    expect(await inbox(REQUESTER, ids[0])).toEqual([`comment_added by ${TEAMMATE}`, `request_picked_up by ${PICKER}`]);
    expect(await inbox(REQUESTER, ids[1])).toEqual([`request_picked_up by ${PICKER}`]);
    expect(await inbox(TEAMMATE, ids[0])).toEqual([`request_picked_up by ${PICKER}`]);
    for (const id of ids) expect(await subscribed(PICKER, id)).toBe(true);
  });
});

describe("Reviewers", () => {
  it("subscribes each Reviewer when they're asked, on a new Request or later", async () => {
    const id = await file(REQUESTER, [TEAMMATE]);
    expect(await subscribed(TEAMMATE, id)).toBe(true);
    expect(await subscribed(PICKER, id)).toBe(false);
    expect(await askToReview(REQUESTER, id, PICKER)).toMatchObject({ success: true });
    expect(await subscribed(PICKER, id)).toBe(true);
    await comment(REQUESTER, id);
    expect(await recipients(id, "comment_added")).toEqual([PICKER, TEAMMATE]);
  });
});

describe("Unsubscribe", () => {
  it("lasts through other people's comments, pickups and handovers", async () => {
    const id = await file(REQUESTER);
    expect(await choose(REQUESTER, id, false)).toEqual({ success: true, subscribed: false });
    await comment(TEAMMATE, id);
    expect(await choose(TEAMMATE, id, false)).toEqual({ success: true, subscribed: false });
    await comment(ADMIN, id);
    await pickUp(PICKER, id);
    await changeRole(REQUESTER, "viewer");
    expect(await handOver(ADMIN, id, PICKER)).toMatchObject({ success: true });
    await comment(PICKER, id);
    expect(await subscribed(TEAMMATE, id)).toBe(false);
    expect(await subscribed(REQUESTER, id)).toBe(false);
    expect(await inbox(TEAMMATE, id)).toEqual([]);
    expect(await inbox(REQUESTER, id)).toEqual([]);
  });

  it("ends when the person comments, picks the Request up or is asked to review", async () => {
    const commented = await file(REQUESTER);
    await choose(REQUESTER, commented, false);
    await comment(REQUESTER, commented);
    expect(await subscribed(REQUESTER, commented)).toBe(true);

    const picked = await file(REQUESTER);
    await choose(PICKER, picked, false);
    await pickUp(PICKER, picked);
    expect(await subscribed(PICKER, picked)).toBe(true);

    const reviewed = await file(REQUESTER);
    await choose(TEAMMATE, reviewed, false);
    await askToReview(REQUESTER, reviewed, TEAMMATE);
    expect(await subscribed(TEAMMATE, reviewed)).toBe(true);
  });
});

describe("Viewers", () => {
  // #661 (spec #660): a Viewer comments now, and their comment subscribes them the way it subscribes anyone.
  it("are subscribed by their own comment, even after Unsubscribe, and then hear the replies", async () => {
    const id = await file(REQUESTER);
    expect(await comment(VIEWER, id, "Is this the export on the invoices page?")).toMatchObject({ success: true });
    expect(await subscribed(VIEWER, id)).toBe(true);
    expect(await inbox(REQUESTER, id)).toEqual([`comment_added by ${VIEWER}`]);
    await comment(REQUESTER, id, "Yes, that one");
    expect(await inbox(VIEWER, id)).toEqual([`comment_added by ${REQUESTER}`]);

    expect(await choose(VIEWER, id, false)).toEqual({ success: true, subscribed: false });
    await comment(VIEWER, id, "One more thing");
    expect(await subscribed(VIEWER, id)).toBe(true);
  });

  it("are otherwise subscribed only by choosing Subscribe, and then get the Request's activity until they Unsubscribe", async () => {
    const id = await file(REQUESTER);
    expect(await subscribed(VIEWER, id)).toBe(false);
    await comment(TEAMMATE, id);
    expect(await inbox(VIEWER, id)).toEqual([]);
    expect(await choose(VIEWER, id, true)).toEqual({ success: true, subscribed: true });
    expect(await subscribed(VIEWER, id)).toBe(true);
    await comment(TEAMMATE, id);
    await pickUp(PICKER, id);
    expect(await inbox(VIEWER, id)).toEqual([`comment_added by ${TEAMMATE}`, `request_picked_up by ${PICKER}`]);
    expect(await choose(VIEWER, id, false)).toEqual({ success: true, subscribed: false });
    await markDone(PICKER, id);
    expect(await inbox(VIEWER, id)).toHaveLength(2);
  });
});

describe("Guests", () => {
  it("are subscribed to their own submission and hear about it, as does the Member who takes it on", async () => {
    const id = await file(GUEST);
    expect(await subscribed(GUEST, id)).toBe(true);
    expect(await takeOn(PICKER, id)).toMatchObject({ success: true });
    expect(await subscribed(PICKER, id)).toBe(true);
    await comment(TEAMMATE, id);
    expect(await recipients(id, "comment_added")).toEqual([GUEST, PICKER]);
  });

  it("can't subscribe to a Request that isn't theirs", async () => {
    const id = await file(REQUESTER);
    expect(await choose(GUEST, id, true)).toEqual({ error: "Request not found." });
    await comment(TEAMMATE, id);
    expect(await inbox(GUEST, id)).toEqual([]);
  });
});

describe("after a handover", () => {
  it("sends comments to the new Requester, and to the original creator only while they're subscribed", async () => {
    const id = await file(REQUESTER);
    await pickUp(PICKER, id);
    await changeRole(REQUESTER, "viewer");
    expect(await handOver(ADMIN, id, TEAMMATE)).toMatchObject({ success: true });
    expect(await subscribed(TEAMMATE, id)).toBe(true);
    await comment(PICKER, id, "First");
    expect(await recipients(id, "comment_added")).toEqual([REQUESTER, TEAMMATE]);
    await choose(REQUESTER, id, false);
    await comment(PICKER, id, "Second");
    expect(await inbox(REQUESTER, id)).toEqual([`request_picked_up by ${PICKER}`, `comment_added by ${PICKER}`]);
    expect(await inbox(TEAMMATE, id)).toEqual([
      `handed_over by ${ADMIN}`,
      `comment_added by ${PICKER}`,
      `comment_added by ${PICKER}`,
    ]);
  });
});

describe("losing sight of a Request", () => {
  it("ends the subscription: someone who became a Guest or left the workspace gets nothing from it", async () => {
    const id = await file(REQUESTER);
    await comment(TEAMMATE, id);
    await pickUp(PICKER, id);
    await changeRole(TEAMMATE, "guest");
    await removeMember(ORG, PICKER);
    const before = { teammate: await inbox(TEAMMATE, id), picker: await inbox(PICKER, id) };
    await comment(ADMIN, id);
    expect(await inbox(REQUESTER, id)).toContain(`comment_added by ${ADMIN}`);
    expect(await inbox(TEAMMATE, id)).toEqual(before.teammate);
    expect(await inbox(PICKER, id)).toEqual(before.picker);
  });
});

describe("one item per person per event", () => {
  it("never tells anyone about their own action, and never twice", async () => {
    // The Requester is subscribed by filing, by commenting and by picking it up: still one item for the next comment.
    const id = await file(REQUESTER);
    await comment(REQUESTER, id);
    await pickUp(REQUESTER, id);
    await comment(TEAMMATE, id);
    expect(await inbox(REQUESTER, id)).toEqual([`comment_added by ${TEAMMATE}`]);
    expect(await inbox(TEAMMATE, id)).toEqual([]);
  });
});
