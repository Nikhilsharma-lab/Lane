/**
 * Statement ceilings and guard checks for the server loaders (plan items 1.8,
 * 1.9 and 1.15a). Every loader takes the session-derived MemberAuth explicitly,
 * and the count route also exercises session-derived authorization.
 *
 * ISOLATION: seeds its own viewer, Projects, Requests, comments, attachments
 * and notifications inside the shared org_test_a / org_test_b fixtures and
 * removes them all in afterAll. Assertions on the shared workspace use
 * containment, never exact row counts, because other files seed org_test_a.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// "server-only" is Next's build-time marker (aliased by the compiler, not a
// runtime dependency); Vitest cannot resolve it, so the loaders get an empty module.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const session = vi.hoisted(() => ({ current: null as Session | null }));
vi.mock("@/lib/session", () => ({ readSession: async () => session.current }));

import {
  db,
  queryCounter,
  comments,
  notifications,
  profiles,
  projects,
  requestAgreementEvents,
  requestAgreements,
  requestAttachments,
  requests,
} from "@/db";
import type { Session } from "@/lib/session";
import { REQUEST_PRIORITIES } from "@/lib/request-constants";
import { GET as unreadCount } from "@/app/api/notifications/unread/route";
import { loadShell } from "./shell";
import { loadProjects } from "./projects";
import { countNeedsYou } from "./inbox";
import { countInboxUnread } from "./notifications";
import { loadRequestDetail, loadRequestList } from "./requests";
import { addMembers, removeMember } from "@/test/member-fixtures";
import {
  ADMIN,
  admin,
  doneRequests,
  foreignDone,
  foreignProject,
  foreignRequest,
  VIEWER,
  viewer,
  viewerDone,
  viewerProject,
  viewerRequest,
  MEMBER,
  member,
  memberProject,
  memberRequest,
  notificationIds,
  ORG,
  OTHER_ADMIN,
  OTHER_ORG,
  pendingAttachment,
  reviewedRequest,
  reviewer,
  uploadedAttachment,
} from "./loaders-fixtures";

beforeAll(async () => {
  await db
    .insert(profiles)
    .values({ id: VIEWER, fullName: "Loader Viewer", email: "loader-viewer@test.local", role: "designer" })
    .onConflictDoNothing();
  // The reviewers below still count while they are on a paid seat here.
  await addMembers(ORG, { [ADMIN]: "admin", [MEMBER]: "member", [OTHER_ADMIN]: "member", [VIEWER]: "viewer" });
  await db.insert(projects).values([
    { id: memberProject, orgId: ORG, name: "Loader member project", createdBy: MEMBER },
    { id: viewerProject, orgId: ORG, name: "Loader viewer project", createdBy: VIEWER },
    { id: foreignProject, orgId: OTHER_ORG, name: "Loader foreign project", createdBy: OTHER_ADMIN },
  ]);
  await db.insert(requests).values([
    {
      id: memberRequest,
      orgId: ORG,
      title: "Loader member Request",
      description: "Seeded by loaders.test.ts",
      createdBy: MEMBER,
      projectId: memberProject,
      status: "in_progress",
      assignedTo: ADMIN,
    },
    {
      id: viewerRequest,
      orgId: ORG,
      title: "Loader viewer Request",
      description: "Seeded by loaders.test.ts",
      createdBy: VIEWER,
      projectId: viewerProject,
    },
    {
      id: reviewedRequest,
      orgId: ORG,
      title: "Loader reviewed Request",
      description: "Seeded by loaders.test.ts",
      createdBy: MEMBER,
    },
    {
      id: foreignRequest,
      orgId: OTHER_ORG,
      title: "Loader foreign Request",
      description: "Seeded by loaders.test.ts",
      createdBy: OTHER_ADMIN,
    },
    // Done Requests sit far in the future so they are the newest in org_test_a.
    ...doneRequests.map((id, index) => ({
      id,
      orgId: ORG,
      title: `Loader Done ${index}`,
      description: "Seeded by loaders.test.ts",
      createdBy: MEMBER,
      status: "done" as const,
      createdAt: new Date(Date.UTC(2099, 0, 1, 0, 0, index)),
    })),
    {
      id: foreignDone,
      orgId: OTHER_ORG,
      title: "Loader foreign Done",
      description: "Seeded by loaders.test.ts",
      createdBy: OTHER_ADMIN,
      status: "done" as const,
      createdAt: new Date(Date.UTC(2099, 0, 1)),
    },
    ...viewerDone.map((id, index) => ({
      id,
      orgId: ORG,
      title: `Loader viewer Done ${index}`,
      description: "Seeded by loaders.test.ts",
      createdBy: VIEWER,
      status: "done" as const,
      createdAt: new Date(Date.UTC(2080, 0, index + 1)),
    })),
  ]);
  await db.insert(requestAgreements).values({
    requestId: reviewedRequest,
    orgId: ORG,
    reviewers: [
      reviewer(ADMIN, "Test Admin", { kind: "concern", reason: "The API cannot page this yet." }),
      reviewer(VIEWER, "Loader Viewer", { kind: "looks_good", reason: "" }),
      reviewer(OTHER_ADMIN, "Other Admin", null),
    ],
  });
  await db.insert(comments).values([
    { requestId: memberRequest, authorId: MEMBER, body: "First comment", createdAt: new Date("2026-01-01T08:00:00Z") },
    { requestId: memberRequest, authorId: ADMIN, body: "Second comment", createdAt: new Date("2026-01-01T09:00:00Z") },
  ]);
  await db.insert(requestAttachments).values([
    {
      id: uploadedAttachment,
      orgId: ORG,
      requestId: memberRequest,
      uploadedBy: MEMBER,
      storagePath: `loaders-test/${uploadedAttachment}`,
      fileName: "brief.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1024,
      uploadedAt: new Date("2026-01-01T08:30:00Z"),
    },
    {
      id: pendingAttachment,
      orgId: ORG,
      requestId: memberRequest,
      uploadedBy: MEMBER,
      storagePath: `loaders-test/${pendingAttachment}`,
      fileName: "pending.png",
      mimeType: "image/png",
      sizeBytes: 2048,
      uploadedAt: null,
    },
  ]);
  await db.insert(notifications).values([
    // Admin: two unread that count, one read, one in another workspace.
    {
      id: notificationIds[0],
      userId: ADMIN,
      orgId: ORG,
      type: "comment_added",
      requestId: memberRequest,
      actorId: MEMBER,
    },
    { id: notificationIds[1], userId: ADMIN, orgId: ORG, type: "invite_accepted", requestId: null, actorId: MEMBER },
    {
      id: notificationIds[2],
      userId: ADMIN,
      orgId: ORG,
      type: "request_done",
      requestId: memberRequest,
      actorId: MEMBER,
      readAt: new Date(),
    },
    {
      id: notificationIds[3],
      userId: ADMIN,
      orgId: OTHER_ORG,
      type: "invite_accepted",
      requestId: null,
      actorId: MEMBER,
    },
    // Viewer: their own unread events, workspace-wide ones included.
    {
      id: notificationIds[4],
      userId: VIEWER,
      orgId: ORG,
      type: "request_picked_up",
      requestId: viewerRequest,
      actorId: MEMBER,
    },
    {
      id: notificationIds[5],
      userId: VIEWER,
      orgId: ORG,
      type: "comment_added",
      requestId: memberRequest,
      actorId: MEMBER,
    },
    { id: notificationIds[6], userId: VIEWER, orgId: ORG, type: "invite_accepted", requestId: null, actorId: MEMBER },
  ]);
});

afterAll(async () => {
  for (const id of [ADMIN, MEMBER, OTHER_ADMIN, VIEWER]) await removeMember(ORG, id);
  await db.delete(notifications).where(inArray(notifications.id, notificationIds));
  await db
    .delete(requests)
    .where(
      inArray(requests.id, [
        memberRequest,
        viewerRequest,
        reviewedRequest,
        foreignRequest,
        foreignDone,
        ...doneRequests,
        ...viewerDone,
      ]),
    );
  await db.delete(projects).where(inArray(projects.id, [memberProject, viewerProject, foreignProject]));
  await db.delete(profiles).where(inArray(profiles.id, [VIEWER]));
});

describe("loadShell", () => {
  it("returns the profile and the workspace name in one statement", async () => {
    const { result, statements } = await queryCounter.measure(() => loadShell(admin));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result).toEqual({
      fullName: "Test Admin",
      email: "admin-a@test.local",
      profileRole: "pm",
      workspaceName: "Test Workspace A",
    });
  });

  it("reports a missing profile or workspace row as null", async () => {
    expect(await loadShell({ userId: "user_loaders_nobody", orgId: ORG, role: "member" })).toBeNull();
    expect(await loadShell({ userId: MEMBER, orgId: "org_loaders_missing", role: "member" })).toBeNull();
  });
});

describe("loadProjects", () => {
  it("lists the workspace's Projects for a member in one statement, scoped to the workspace", async () => {
    const { result, statements } = await queryCounter.measure(() => loadProjects(member));
    expect(statements).toBeLessThanOrEqual(1);
    const ids = result.map((project) => project.id);
    expect(ids).toContain(memberProject);
    expect(ids).toContain(viewerProject);
    expect(ids).not.toContain(foreignProject);
    expect(result).toEqual([...result].sort((a, b) => a.name.localeCompare(b.name)));
  });

  it("lists every Project in the workspace for a Viewer, as for a member", async () => {
    const { result, statements } = await queryCounter.measure(() => loadProjects(viewer));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result).toEqual(await loadProjects(member));
  });
});

describe("the Inbox's counts", () => {
  // #205: the bell counts Needs-you items from one read of Request state; nothing is written on a load.
  it("counts the bell's Needs-you items in one statement", async () => {
    const { result, statements } = await queryCounter.measure(() => countNeedsYou(admin));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("gives a viewer no Needs-you items and runs no read for them", async () => {
    const { result, statements } = await queryCounter.measure(() => countNeedsYou(viewer));
    expect(statements).toBe(0);
    expect(result).toBe(0);
  });

  it("counts each person's own unread For-your-information items in one statement, workspace-wide ones included", async () => {
    const { result, statements } = await queryCounter.measure(() => countInboxUnread(admin));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result).toBe(2);
    expect(await countInboxUnread(viewer)).toBe(3);
  });

  it("serves both scoped counts through the current GET endpoint", async () => {
    for (const auth of [admin, viewer]) {
      session.current = { userId: auth.userId, orgId: auth.orgId, role: auth.role };
      const response = await unreadCount(
        new Request(`http://lane.test/api/notifications/unread?${new URLSearchParams({ org: ORG })}`),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        count: await countNeedsYou(auth),
        unread: auth.role === "viewer" ? 3 : 2,
      });
    }
  });
});

describe("review state (#77)", () => {
  const expected = { concerns: [{ name: "Test Admin", reason: "The API cannot page this yet." }], unanswered: 1 };

  it("gives each list row its open concerns and unanswered count, with one roster read for the whole list", async () => {
    const { result, statements } = await queryCounter.measure(() => loadRequestList(member));
    expect(statements).toBeLessThanOrEqual(2);
    expect(result.rows.find((row) => row.id === reviewedRequest)?.reviewState).toEqual(expected);
    expect(result.rows.find((row) => row.id === memberRequest)?.reviewState).toBeNull();
  });

  it("gives Request detail the same review state", async () => {
    expect((await loadRequestDetail(member, reviewedRequest))?.request.reviewState).toEqual(expected);
    expect((await loadRequestDetail(member, memberRequest))?.request.reviewState).toBeNull();
  });

  it("gives Request detail each saved reviewer's shape, answered or not, so the page holds their rows while they load (#295)", async () => {
    // In saved order: a concern (with its reason line), a Looks good and an unanswered review; none asked with a note.
    expect((await loadRequestDetail(member, reviewedRequest))?.request.reviewerOutline).toEqual([
      { note: false, concern: true, mine: false },
      { note: false, concern: false, mine: false },
      { note: false, concern: false, mine: false },
    ]);
    // The reader's own review is marked: they get Looks good and Raise a concern on it.
    expect(
      (await loadRequestDetail({ ...member, userId: OTHER_ADMIN }, reviewedRequest))?.request.reviewerOutline?.map(
        (r) => r.mine,
      ),
    ).toEqual([false, false, true]);
    expect((await loadRequestDetail(member, memberRequest))?.request.reviewerOutline).toEqual([]);
  });

  it("gives Request detail the reader's step actions from the saved Request and the reader, with no roster read (#295, #721)", async () => {
    // In progress, filed by the Member: they may close it without a result.
    expect((await loadRequestDetail(member, memberRequest))?.request.stepOutline).toEqual({
      actions: [{ action: "closeWithoutResult", label: "Close without a result" }],
      more: [],
    });
    // Someone else can't, and isn't told who can: nothing is held for them, nor for a Viewer.
    for (const reader of [
      { ...member, userId: OTHER_ADMIN },
      { ...member, role: "viewer" as const },
    ])
      expect((await loadRequestDetail(reader, memberRequest))?.request.stepOutline).toEqual({ actions: [], more: [] });
  });

  it("gives Request detail the Activity stream's saved facts: each reviewer's answer once picked up, and a follow-up's reason (#721)", async () => {
    // While Open the Reviewers section shows the answers, so the stream gets none.
    expect((await loadRequestDetail(member, reviewedRequest))?.request.reviewAnswers).toEqual([]);
    const pickedUp = randomUUID();
    await db.insert(requests).values({
      id: pickedUp,
      orgId: ORG,
      title: "Loader picked-up follow-up",
      description: "Seeded by loaders-detail.test.ts",
      createdBy: MEMBER,
      status: "in_progress",
      assignedTo: ADMIN,
      pickedUpAt: new Date("2026-10-22T09:00:00Z"),
      followUpOf: memberRequest,
    });
    await db.insert(requestAgreements).values({
      requestId: pickedUp,
      orgId: ORG,
      reviewers: [
        reviewer(ADMIN, "Test Admin", { kind: "concern", reason: "The API cannot page this yet." }),
        reviewer(OTHER_ADMIN, "Other Admin", null),
        reviewer(VIEWER, "Loader Viewer", { kind: "looks_good", reason: "" }),
      ],
    });
    await db.insert(requestAgreementEvents).values({
      orgId: ORG,
      requestId: pickedUp,
      revision: 1,
      operationId: randomUUID(),
      actorId: MEMBER,
      kind: "follow_up_created",
      payload: {
        version: 1,
        fingerprint: "f",
        input: { reason: "Refunds still fail." },
        result: { success: true, revision: 1 },
      },
    });
    try {
      const detail = (await loadRequestDetail(member, pickedUp))?.request;
      expect(detail?.pickedUpAt).toBe("2026-10-22T09:00:00.000Z");
      expect(detail?.doneAt).toBeNull();
      expect(detail?.followUpReason).toBe("Refunds still fail.");
      // Only the answers given, in the order asked, by each reviewer's current name.
      expect(detail?.reviewAnswers).toEqual([
        {
          name: "Test Admin",
          kind: "concern",
          at: "2026-10-21T10:00:00.000Z",
          reason: "The API cannot page this yet.",
        },
        { name: "Loader Viewer", kind: "looks_good", at: "2026-10-21T10:00:00.000Z", reason: "" },
      ]);
      expect((await loadRequestDetail(member, memberRequest))?.request.followUpReason).toBeNull();
    } finally {
      await db.delete(requestAgreementEvents).where(eq(requestAgreementEvents.requestId, pickedUp));
      await db.delete(requestAgreements).where(eq(requestAgreements.requestId, pickedUp));
      await db.delete(requests).where(eq(requests.id, pickedUp));
    }
  });
});

describe("loadRequestDetail", () => {
  it("reads the Request, its comments and its uploaded attachments in at most three statements and no list query (plan item 1.10)", async () => {
    const { result, statements } = await queryCounter.measure(() => loadRequestDetail(member, memberRequest));
    expect(statements).toBeLessThanOrEqual(3);
    expect(result?.request).toMatchObject({
      id: memberRequest,
      title: "Loader member Request",
      creatorName: "Test Member",
      assigneeName: "Test Admin",
      projectName: "Loader member project",
    });
    // Plan item 2.5: the strip's code, and the panel's priority, from the same statement.
    expect(result?.request.requestNumber).toBeGreaterThan(0);
    expect(REQUEST_PRIORITIES).toContain(result?.request.priority);
    expect(result?.comments.map((comment) => comment.body)).toEqual(["First comment", "Second comment"]);
    expect(result?.attachments.map((attachment) => attachment.id)).toEqual([uploadedAttachment]);
  });

  it("returns null without a statement for a malformed id", async () => {
    const { result, statements } = await queryCounter.measure(() => loadRequestDetail(member, "not-a-uuid"));
    expect(statements).toBe(0);
    expect(result).toBeNull();
  });

  it("keeps the workspace guard, and opens any Request in it to a Viewer", async () => {
    // The parallel comment and attachment reads join back to the Request's guard.
    const blocked = await queryCounter.measure(() => loadRequestDetail(member, foreignRequest));
    expect(blocked.result).toBeNull();
    expect(blocked.statements).toBeLessThanOrEqual(3);
    expect((await loadRequestDetail(viewer, memberRequest))?.request.id).toBe(memberRequest);
  });
});
