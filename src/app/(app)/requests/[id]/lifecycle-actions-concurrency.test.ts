import { callAction } from "@/lib/action-call";
import { queryCounter } from "@/db";
import { addMembers } from "@/test/member-fixtures";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Session } from "@/lib/session";
import { db, comments, notifications, profiles, requests, workspaces } from "@/db";
import { and, eq, inArray } from "drizzle-orm";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

let sessionQueue: Session[] = [];

vi.mock("@/lib/session", () => ({
  readSession: vi.fn(async () => sessionQueue.shift() ?? null),
}));

const WORKSPACE_ID = "00000000-0000-4000-a000-00000000a101";
const REQUESTER_ID = "00000000-0000-4000-a000-00000000a110";
const FIRST_MEMBER_ID = "00000000-0000-4000-a000-00000000a120";
const SECOND_MEMBER_ID = "00000000-0000-4000-a000-00000000a130";
const REQUEST_ID = "00000000-0000-4000-a000-00000000a140";
const OTHER_WORKSPACE_ID = "00000000-0000-4000-a000-00000000a102";
const FOREIGN_OPEN_ID = "00000000-0000-4000-a000-00000000a150";
const FOREIGN_PROGRESS_ID = "00000000-0000-4000-a000-00000000a160";
const FOREIGN_DONE_ID = "00000000-0000-4000-a000-00000000a170";
const OWN_REQUEST_ID = "00000000-0000-4000-a000-00000000a180";
const MISSING_REQUEST_ID = "00000000-0000-4000-a000-00000000a190";

beforeAll(async () => {
  await db.insert(workspaces).values({
    id: WORKSPACE_ID,
    name: "Lifecycle Concurrency",
    slug: "lifecycle-concurrency",
  });
  await db.insert(workspaces).values({
    id: OTHER_WORKSPACE_ID,
    name: "Lifecycle Hidden Requests",
    slug: "lifecycle-hidden-requests",
  });
  await db.insert(profiles).values([
    {
      id: REQUESTER_ID,
      fullName: "Requester",
      email: "requester@lifecycle.test",
      role: "pm",
    },
    {
      id: FIRST_MEMBER_ID,
      fullName: "First Member",
      email: "first@lifecycle.test",
      role: "designer",
    },
    {
      id: SECOND_MEMBER_ID,
      fullName: "Second Member",
      email: "second@lifecycle.test",
      role: "developer",
    },
  ]);
  await addMembers(WORKSPACE_ID, {
    [REQUESTER_ID]: "member",
    [FIRST_MEMBER_ID]: "member",
    [SECOND_MEMBER_ID]: "member",
  });
  await db.insert(requests).values({
    id: REQUEST_ID,
    orgId: WORKSPACE_ID,
    title: "Only one lifecycle transition may win",
    description: "Concurrency proof",
    status: "open",
    createdBy: REQUESTER_ID,
  });
  await db.insert(requests).values([
    ...[
      { id: FOREIGN_OPEN_ID, status: "open" as const },
      { id: FOREIGN_PROGRESS_ID, status: "in_progress" as const },
      { id: FOREIGN_DONE_ID, status: "done" as const },
    ].map((row) => ({
      ...row,
      orgId: OTHER_WORKSPACE_ID,
      title: "Hidden Request",
      description: "Visibility regression fixture",
      createdBy: REQUESTER_ID,
    })),
    {
      id: OWN_REQUEST_ID,
      orgId: WORKSPACE_ID,
      title: "Request filed before becoming a Viewer",
      description: "Visibility regression fixture",
      createdBy: SECOND_MEMBER_ID,
    },
  ]);
});

afterAll(async () => {
  await db.delete(notifications).where(inArray(notifications.orgId, [WORKSPACE_ID, OTHER_WORKSPACE_ID]));
  await db.delete(requests).where(inArray(requests.orgId, [WORKSPACE_ID, OTHER_WORKSPACE_ID]));
  await db.delete(profiles).where(eq(profiles.id, REQUESTER_ID));
  await db.delete(profiles).where(eq(profiles.id, FIRST_MEMBER_ID));
  await db.delete(profiles).where(eq(profiles.id, SECOND_MEMBER_ID));
  await db.delete(workspaces).where(inArray(workspaces.id, [WORKSPACE_ID, OTHER_WORKSPACE_ID]));
});

function splitResults(results: Array<{ error?: string; success?: boolean }>) {
  return {
    successes: results.filter((result) => result.success === true),
    failures: results.filter((result) => Boolean(result.error)),
  };
}

describe("atomic Request lifecycle transitions", () => {
  it("allows only one concurrent pickup and one pickup notification", async () => {
    sessionQueue = [
      { userId: FIRST_MEMBER_ID, orgId: WORKSPACE_ID, role: "member" },
      { userId: SECOND_MEMBER_ID, orgId: WORKSPACE_ID, role: "member" },
    ];
    const { pickUpRequest } = await import("./actions");

    const results = await Promise.all([
      pickUpRequest(REQUEST_ID, { orgId: WORKSPACE_ID }),
      pickUpRequest(REQUEST_ID, { orgId: WORKSPACE_ID }),
    ]);
    const { successes, failures } = splitResults(results);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const [request] = await db
      .select({
        status: requests.status,
        assignedTo: requests.assignedTo,
      })
      .from(requests)
      .where(eq(requests.id, REQUEST_ID));
    expect(request.status).toBe("in_progress");
    expect([FIRST_MEMBER_ID, SECOND_MEMBER_ID]).toContain(request.assignedTo);

    const pickupNotifications = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.requestId, REQUEST_ID), eq(notifications.type, "request_picked_up")));
    expect(pickupNotifications).toHaveLength(1);
  });

  it("allows only one concurrent completion and one Done notification", async () => {
    sessionQueue = [
      { userId: FIRST_MEMBER_ID, orgId: WORKSPACE_ID, role: "member" },
      { userId: SECOND_MEMBER_ID, orgId: WORKSPACE_ID, role: "member" },
    ];
    const { markDone } = await import("./actions");

    const results = await Promise.all([
      markDone(REQUEST_ID, { orgId: WORKSPACE_ID }),
      markDone(REQUEST_ID, { orgId: WORKSPACE_ID }),
    ]);
    const { successes, failures } = splitResults(results);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const [request] = await db.select({ status: requests.status }).from(requests).where(eq(requests.id, REQUEST_ID));
    expect(request.status).toBe("done");

    // #621: one Done, so one item for each subscriber but whoever won: the Requester, and whoever picked it up
    // above unless they're the one who marked it Done.
    const doneNotifications = await db
      .select({ userId: notifications.userId, actorId: notifications.actorId })
      .from(notifications)
      .where(and(eq(notifications.requestId, REQUEST_ID), eq(notifications.type, "request_done")));
    expect(new Set(doneNotifications.map((n) => n.actorId)).size).toBe(1);
    const recipients = doneNotifications.map((n) => n.userId);
    expect(recipients).toContain(REQUESTER_ID);
    expect(new Set(recipients).size).toBe(recipients.length);
    expect(recipients).not.toContain(doneNotifications[0].actorId);
  });
});

describe("Request visibility in rejected actions", () => {
  function actAs(role: Session["role"] = "member") {
    sessionQueue = [{ userId: SECOND_MEMBER_ID, orgId: WORKSPACE_ID, role }];
  }

  it.each([
    { action: "pickUpRequest" as const, hiddenId: FOREIGN_OPEN_ID, status: "open" },
    { action: "markDone" as const, hiddenId: FOREIGN_PROGRESS_ID, status: "in_progress" },
    { action: "undoMarkDone" as const, hiddenId: FOREIGN_DONE_ID, status: "done" },
  ])(
    "$action returns the same denial for missing and foreign Requests without changing the hidden Request",
    async ({ action, hiddenId, status }) => {
      const actions = await import("./actions");
      for (const id of [MISSING_REQUEST_ID, hiddenId, "not-a-uuid"]) {
        actAs();
        expect(await actions[action](id, { orgId: WORKSPACE_ID })).toEqual({ error: "Not found" });
      }
      const [hidden] = await db
        .select({ status: requests.status, assignedTo: requests.assignedTo })
        .from(requests)
        .where(eq(requests.id, hiddenId));
      expect(hidden).toEqual({ status, assignedTo: null });
      expect(
        await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.requestId, hiddenId)),
      ).toEqual([]);
    },
  );

  it.each([
    { action: "pickUpRequests" as const, hiddenId: FOREIGN_OPEN_ID, status: "open" },
    { action: "markDoneMany" as const, hiddenId: FOREIGN_PROGRESS_ID, status: "in_progress" },
  ])("$action gives missing and foreign IDs identical failure reasons", async ({ action, hiddenId, status }) => {
    const actions = await import("./actions");
    actAs();
    expect(await actions[action]([MISSING_REQUEST_ID, hiddenId], { orgId: WORKSPACE_ID })).toEqual({
      moved: [],
      failed: [
        { id: MISSING_REQUEST_ID, error: "Not found" },
        { id: hiddenId, error: "Not found" },
      ],
    });
    const [hidden] = await db
      .select({ status: requests.status, assignedTo: requests.assignedTo })
      .from(requests)
      .where(eq(requests.id, hiddenId));
    expect(hidden).toEqual({ status, assignedTo: null });
    expect(
      await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.requestId, hiddenId)),
    ).toEqual([]);
  });

  it("comments on any Request in the workspace, and can't tell a missing Request from a foreign one", async () => {
    const { addComment } = await import("./actions");
    const form = new FormData();
    form.set("body", "Visibility regression comment");
    for (const id of [MISSING_REQUEST_ID, FOREIGN_OPEN_ID]) {
      actAs("viewer");
      expect(await addComment(id, form, { orgId: WORKSPACE_ID })).toEqual({ error: "Not found" });
    }
    expect(
      await db
        .select({ id: comments.id })
        .from(comments)
        .where(inArray(comments.requestId, [FOREIGN_OPEN_ID])),
    ).toEqual([]);
    // #661, #665: a Viewer comments on a Request in the workspace, here one they filed as a Member.
    actAs("viewer");
    expect(await addComment(OWN_REQUEST_ID, form, { orgId: WORKSPACE_ID })).toMatchObject({ success: true });
    expect(
      await db
        .select({ authorId: comments.authorId, body: comments.body })
        .from(comments)
        .where(eq(comments.requestId, OWN_REQUEST_ID)),
    ).toEqual([{ authorId: SECOND_MEMBER_ID, body: "Visibility regression comment" }]);
  });
});

it("forwards pre-write expiry through both the single and bulk adapters", async () => {
  sessionQueue = [];
  const { markDone, markDoneMany } = await import("./actions");
  for (const action of [
    () => markDone(REQUEST_ID, { orgId: WORKSPACE_ID }),
    () => markDoneMany([REQUEST_ID], { orgId: WORKSPACE_ID }),
  ]) {
    const run = vi.fn(action);
    const observed = await queryCounter.measure(() => callAction(run));
    expect(observed.result).toMatchObject({ sessionExpired: true });
    expect(run).toHaveBeenCalledTimes(1);
    expect(observed.statements).toBe(0);
  }
});
it("never retries a real role denial containing the former matched phrase", async () => {
  sessionQueue = [{ userId: SECOND_MEMBER_ID, orgId: WORKSPACE_ID, role: "guest" }];
  const { markDone } = await import("./actions");
  const run = vi.fn(() => markDone(REQUEST_ID, { orgId: WORKSPACE_ID }));
  const observed = await queryCounter.measure(() => callAction(run));
  expect(observed.result).toEqual({ error: "You can’t change Requests in this workspace." });
  expect(run).toHaveBeenCalledTimes(1);
  expect(observed.statements).toBe(0);
});
it("never marks or replays a batch with a committed move and a refused row", async () => {
  const [row] = await db
    .insert(requests)
    .values({
      orgId: WORKSPACE_ID,
      title: "Partial recovery",
      description: "Batch boundary",
      createdBy: REQUESTER_ID,
      status: "in_progress",
    })
    .returning({ id: requests.id });
  sessionQueue = [{ userId: FIRST_MEMBER_ID, orgId: WORKSPACE_ID, role: "member" }];
  const { markDoneMany } = await import("./actions");
  const run = vi.fn(() => markDoneMany([row.id, MISSING_REQUEST_ID], { orgId: WORKSPACE_ID }));
  const result = await callAction(run);
  expect(result).toEqual({ moved: [row.id], failed: [{ id: MISSING_REQUEST_ID, error: "Not found" }] });
  expect(run).toHaveBeenCalledTimes(1);
  expect(await db.select({ status: requests.status }).from(requests).where(eq(requests.id, row.id))).toEqual([
    { status: "done" },
  ]);
});
