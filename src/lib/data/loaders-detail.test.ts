/**
 * Statement ceilings and guard checks for the server loaders (plan items 1.8,
 * 1.9 and 1.15a). Every loader takes the session-derived MemberAuth explicitly,
 * and the count route also exercises session-derived authorization.
 *
 * ISOLATION: seeds its own guest, Projects, Requests, comments, attachments
 * and notifications inside the shared org_test_a / org_test_b fixtures and
 * removes them all in afterAll. Assertions on the shared workspace use
 * containment, never exact row counts, because other files seed org_test_a.
 */
import { inArray } from "drizzle-orm";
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
  requestAgreements,
  requestAttachments,
  requests,
} from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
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
  GUEST,
  guest,
  guestDone,
  guestProject,
  guestRequest,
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
    .values({ id: GUEST, fullName: "Loader Guest", email: "loader-guest@test.local", role: "designer" })
    .onConflictDoNothing();
  // The reviewers below still count while they are on a paid seat here.
  await addMembers(ORG, { [ADMIN]: "admin", [MEMBER]: "member", [OTHER_ADMIN]: "member", [GUEST]: "guest" });
  await db.insert(projects).values([
    { id: memberProject, orgId: ORG, name: "Loader member project", createdBy: MEMBER },
    { id: guestProject, orgId: ORG, name: "Loader guest project", createdBy: GUEST },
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
      id: guestRequest,
      orgId: ORG,
      title: "Loader guest Request",
      description: "Seeded by loaders.test.ts",
      createdBy: GUEST,
      projectId: guestProject,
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
    ...guestDone.map((id, index) => ({
      id,
      orgId: ORG,
      title: `Loader guest Done ${index}`,
      description: "Seeded by loaders.test.ts",
      createdBy: GUEST,
      status: "done" as const,
      createdAt: new Date(Date.UTC(2080, 0, index + 1)),
    })),
  ]);
  await db.insert(requestAgreements).values({
    requestId: reviewedRequest,
    orgId: ORG,
    reviewers: [
      reviewer(ADMIN, "Test Admin", { kind: "concern", reason: "The API cannot page this yet." }),
      reviewer(GUEST, "Loader Guest", { kind: "looks_good", reason: "" }),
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
    // Guest: only the event on their own Request is visible.
    {
      id: notificationIds[4],
      userId: GUEST,
      orgId: ORG,
      type: "request_picked_up",
      requestId: guestRequest,
      actorId: MEMBER,
    },
    {
      id: notificationIds[5],
      userId: GUEST,
      orgId: ORG,
      type: "comment_added",
      requestId: memberRequest,
      actorId: MEMBER,
    },
    { id: notificationIds[6], userId: GUEST, orgId: ORG, type: "invite_accepted", requestId: null, actorId: MEMBER },
  ]);
});

afterAll(async () => {
  for (const id of [ADMIN, MEMBER, OTHER_ADMIN, GUEST]) await removeMember(ORG, id);
  await db.delete(notifications).where(inArray(notifications.id, notificationIds));
  await db
    .delete(requests)
    .where(
      inArray(requests.id, [
        memberRequest,
        guestRequest,
        reviewedRequest,
        foreignRequest,
        foreignDone,
        ...doneRequests,
        ...guestDone,
      ]),
    );
  await db.delete(projects).where(inArray(projects.id, [memberProject, guestProject, foreignProject]));
  await db.delete(profiles).where(inArray(profiles.id, [GUEST]));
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
    expect(ids).toContain(guestProject);
    expect(ids).not.toContain(foreignProject);
    expect(result).toEqual([...result].sort((a, b) => a.name.localeCompare(b.name)));
  });

  it("limits a guest to the Projects they created or submitted a Request to", async () => {
    const { result, statements } = await queryCounter.measure(() => loadProjects(guest));
    expect(statements).toBeLessThanOrEqual(1);
    const ids = result.map((project) => project.id);
    expect(ids).toContain(guestProject);
    expect(ids).not.toContain(memberProject);
  });
});

describe("the Inbox's counts", () => {
  // #205: the bell counts Needs-you items from one read of Request state; nothing is written on a load.
  it("counts the bell's Needs-you items in one statement", async () => {
    const { result, statements } = await queryCounter.measure(() => countNeedsYou(admin));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("gives a guest no Needs-you items and runs no read for them", async () => {
    const { result, statements } = await queryCounter.measure(() => countNeedsYou(guest));
    expect(statements).toBe(0);
    expect(result).toBe(0);
  });

  // #666 (spec #660): nobody's For your information is narrowed, so a Viewer counts workspace-wide events and items about anyone's Request.
  const reader: MemberAuth = { ...guest, role: "viewer" };

  it("counts unread For-your-information items in one statement, never other members' events", async () => {
    const { result, statements } = await queryCounter.measure(() => countInboxUnread(admin));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result).toBe(2);
    expect(await countInboxUnread(reader)).toBe(3);
  });

  it("serves both scoped counts through the current GET endpoint", async () => {
    for (const auth of [admin, reader]) {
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

  it("gives Request detail the journey's outline from the saved Request and the reader, with no roster read (#295)", async () => {
    const outline = (await loadRequestDetail(member, memberRequest))?.request.journeyOutline;
    expect(outline?.steps.map((step) => step.state)).toEqual([
      "finished",
      "current",
      "upcoming",
      "upcoming",
      "upcoming",
    ]);
    // The moment stays a moment (#261), so the page shows it in the viewer's zone with LocalTime.
    expect(outline?.steps[0].happened[0]).toEqual(["Requested by Test Member on ", { at: expect.any(String) }, "."]);
    // In progress, filed by the Member: they may close it without a result; someone else is told who can.
    expect(outline?.steps[1].actions).toEqual([
      { action: "closeWithoutResult", label: "Close without a result", available: true, emphasis: "secondary" },
    ]);
    const other = (await loadRequestDetail({ ...member, userId: OTHER_ADMIN }, memberRequest))?.request.journeyOutline;
    expect(other?.steps[1].actions[0]).toMatchObject({
      available: false,
      reason: "Only the Requester, Test Member, can close this.",
    });
    // A Viewer is offered nothing, so nothing is held.
    expect(
      (await loadRequestDetail({ ...member, role: "viewer" }, memberRequest))?.request.journeyOutline?.steps[1].actions,
    ).toEqual([]);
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

  it("keeps the workspace and guest ownership guards", async () => {
    // A guest's parallel comment and attachment reads join back to the Request's guards.
    const blocked = await queryCounter.measure(() => loadRequestDetail(guest, memberRequest));
    expect(blocked.result).toBeNull();
    expect(blocked.statements).toBeLessThanOrEqual(3);
    expect(await loadRequestDetail(member, foreignRequest)).toBeNull();
    expect(await loadRequestDetail(guest, memberRequest)).toBeNull();
    expect((await loadRequestDetail(guest, guestRequest))?.request.id).toBe(guestRequest);
  });
});
