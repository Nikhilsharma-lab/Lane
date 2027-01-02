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
  organizations,
  profiles,
  projects,
  requestAgreements,
  requestAttachments,
  requests,
} from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import type { Session } from "@/lib/session";
import { DONE_PAGE_SIZE, loadOlderFinishedRequests, loadRequestList } from "./requests";
import { rowDue, rowJourney, type OverviewRequest } from "@/lib/request-overview";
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

const FIXTURE_REQUEST = "de7fe180-b51b-4714-8e82-42b775fe53d4";

// #133: Requests along the whole journey, all older than the newest Done one, so a
// status view's database page reaches them from that cursor.
const JOURNEY_ORG = "org_loaders_journey";
const journeyMember: MemberAuth = { userId: MEMBER, orgId: JOURNEY_ORG, role: "member" };
const fingerprint = "a".repeat(64);
const releaseFact = (dueDate: string) => ({
  exposureDate: "2026-10-01",
  audience: "All shoppers",
  evidence: "Rollout log",
  dueDate,
  startDate: "2026-10-01",
  windowKind: "relative" as const,
});
const released = (dueDate: string) => ({
  version: 1 as const,
  ownerId: MEMBER,
  release: releaseFact(dueDate),
  history: [
    {
      operationId: randomUUID(),
      fingerprint,
      actorId: MEMBER,
      at: "2026-10-02T00:00:00Z",
      input: {
        kind: "release" as const,
        exposureDate: "2026-10-01",
        evidence: "Rollout log",
        audienceConfirmed: true as const,
      },
      previousRelease: null,
      release: releaseFact(dueDate),
      previousOwnerId: MEMBER,
      ownerId: MEMBER,
      revision: 1,
    },
  ],
});
const noResult = {
  version: 1,
  kind: "exception",
  reasonCode: "rolled_back",
  reason: "Rolled back",
  actorId: MEMBER,
  ownerId: MEMBER,
  closedAt: "2026-10-03T00:00:00Z",
  operationId: randomUUID(),
  fingerprint,
  release: null,
  revision: 1,
} as const;
const journeyNow = new Date("2026-10-28T12:00:00Z");
const journeyRequests = {
  open: randomUUID(),
  newestDone: randomUUID(),
  measuringLater: randomUUID(),
  dueSoon: randomUUID(),
  overdue: randomUUID(),
  closedInProgress: randomUUID(),
  olderDone: randomUUID(),
};
// #717: one journey Request sits in a Project, so the counts split by Project.
const journeyProject = randomUUID();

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
  // Released and closed Requests can never be deleted (0029, 0030), so they live in their own
  // workspace, which the test database reset removes.
  await db.insert(organizations).values({ id: JOURNEY_ORG, name: "Loaders journey", slug: "loaders-journey" });
  await db
    .insert(projects)
    .values({ id: journeyProject, orgId: JOURNEY_ORG, name: "Loader journey project", createdBy: MEMBER });
  const journeyRow = (id: string, title: string, at: number, facts: Partial<typeof requests.$inferInsert>) => ({
    id,
    orgId: JOURNEY_ORG,
    title,
    description: "Seeded by loaders.test.ts",
    createdBy: MEMBER,
    status: "done" as const,
    createdAt: new Date(Date.UTC(2098, 0, at)),
    ...facts,
  });
  await db.insert(requests).values([
    journeyRow(journeyRequests.open, "Loader journey Open", 1, { status: "open" }),
    journeyRow(journeyRequests.newestDone, "Loader journey newest Done", 9, {}),
    journeyRow(journeyRequests.measuringLater, "Loader Measuring, due in 10 days", 8, {
      releaseState: released("2026-11-07"),
    }),
    journeyRow(journeyRequests.dueSoon, "Loader Measuring, due in 2 days", 7, {
      releaseState: released("2026-10-30"),
      projectId: journeyProject,
    }),
    journeyRow(journeyRequests.overdue, "Loader Measuring, overdue", 6, { releaseState: released("2026-10-20") }),
    journeyRow(journeyRequests.closedInProgress, "Loader closed without a result", 5, {
      status: "in_progress",
      assignedTo: MEMBER,
      exceptionClosure: noResult,
    }),
    journeyRow(journeyRequests.olderDone, "Loader journey older Done", 4, {}),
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

describe("loadRequestList", () => {
  it("reads a member's list in one statement, plus the roster for its reviewers, scoped to the workspace", async () => {
    const { result, statements } = await queryCounter.measure(() => loadRequestList(member));
    expect(statements).toBeLessThanOrEqual(2);
    const ids = result.rows.map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining([memberRequest, viewerRequest, FIXTURE_REQUEST]));
    expect(ids).not.toContain(foreignRequest);
    const row = result.rows.find((item) => item.id === memberRequest)!;
    expect(row).toMatchObject({
      projectName: "Loader member project",
      creatorName: "Test Member",
      assigneeName: "Test Admin",
      status: "in_progress",
    });
  });

  it("lists every Request in the workspace for a Viewer, as for a member", async () => {
    const { result, statements } = await queryCounter.measure(() => loadRequestList(viewer));
    expect(statements).toBeLessThanOrEqual(2);
    const ids = result.rows.map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining([memberRequest, viewerRequest, FIXTURE_REQUEST]));
    expect(ids).not.toContain(foreignRequest);
    expect(ids.sort()).toEqual((await loadRequestList(member)).rows.map((row) => row.id).sort());
  });

  it("loads every active status but only the latest page of Done, leaving status and Project to the browser (plan item 1.7)", async () => {
    const { rows, activeCapped, hasOlderFinished } = await loadRequestList(member);
    const done = rows.filter((row) => row.status === "done").map((row) => row.id);
    expect(done).toHaveLength(DONE_PAGE_SIZE);
    expect(done).toEqual(expect.arrayContaining(doneRequests.slice(2)));
    expect(done).not.toContain(doneRequests[0]);
    expect(done).not.toContain(foreignDone);
    expect(hasOlderFinished).toBe(true);
    expect(activeCapped).toBe(false);
    expect(rows.map((row) => row.status)).toEqual(expect.arrayContaining(["open", "in_progress", "done"]));
    expect(rows.map((row) => row.projectId)).toEqual(expect.arrayContaining([memberProject, null]));
  });

  it("counts every Request the reader can see by status, in the same one statement (A212)", async () => {
    const { result, statements } = await queryCounter.measure(() => loadRequestList(journeyMember, journeyNow));
    expect(statements).toBeLessThanOrEqual(1);
    // #717 (decision 2 on spec #715): Open, In progress and Due soon or overdue too, and each Project's own counts,
    // from the same read. The In progress Request closed without a result counts as Closed.
    expect(result.statusCounts).toEqual({
      open: 1,
      in_progress: 0,
      done: 2,
      measuring: 3,
      closed: 1,
      due: 2,
      projects: {
        [journeyProject]: { open: 0, in_progress: 0, done: 0, measuring: 1, closed: 0, due: 1 },
        none: { open: 1, in_progress: 0, done: 2, measuring: 2, closed: 1, due: 1 },
      },
    });
    // More than the latest page: the headers count the Done Requests still on the server.
    expect((await loadRequestList(member)).statusCounts.done).toBeGreaterThanOrEqual(
      doneRequests.length + viewerDone.length,
    );
    // A Viewer counts what a member counts, and another workspace counts nothing of this one.
    expect((await loadRequestList(viewer)).statusCounts).toEqual((await loadRequestList(member)).statusCounts);
    expect(
      (await loadRequestList({ userId: "user_nobody", orgId: "org_loaders_empty", role: "member" })).statusCounts,
    ).toEqual({ open: 0, in_progress: 0, done: 0, measuring: 0, closed: 0, due: 0, projects: {} });
  });

  it("pages older Done Requests from the oldest one shown, in one statement and inside the workspace", async () => {
    const { result, statements } = await queryCounter.measure(() => loadOlderFinishedRequests(member, doneRequests[2]));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result.rows.map((row) => row.id).slice(0, 2)).toEqual([doneRequests[1], doneRequests[0]]);
    expect(result.rows.every((row) => row.status === "done")).toBe(true);
    expect(result.hasOlderFinished).toBe(false);
    // Another workspace's cursor and a malformed id read nothing.
    expect((await loadOlderFinishedRequests(admin, foreignDone)).rows).toEqual([]);
    const malformed = await queryCounter.measure(() => loadOlderFinishedRequests(member, "not-a-uuid"));
    expect(malformed.statements).toBe(0);
    expect(malformed.result).toEqual({ rows: [], hasOlderFinished: false });
  });

  it("pages a Viewer from any Request in the workspace, never from another workspace's or an unknown one", async () => {
    // Without cursor visibility, a hidden UUID would reveal itself by returning otherwise authorized rows.
    for (const cursorId of [foreignDone, randomUUID()]) {
      expect(await loadOlderFinishedRequests(viewer, cursorId)).toEqual({ rows: [], hasOlderFinished: false });
    }
    const { result, statements } = await queryCounter.measure(() => loadOlderFinishedRequests(viewer, doneRequests[2]));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result).toEqual(await loadOlderFinishedRequests(member, doneRequests[2]));
  });
});

describe("status views in the database (#133)", () => {
  const journeyOf = (rows: OverviewRequest[]) => rows.map((row) => rowJourney(row).label);
  const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

  const page = async (view: Parameters<typeof loadOlderFinishedRequests>[2]) => {
    const { result, statements } = await queryCounter.measure(() =>
      loadOlderFinishedRequests(journeyMember, journeyRequests.newestDone, view, journeyNow),
    );
    expect(statements).toBeLessThanOrEqual(1);
    return result.rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  };

  it("gives every list row the facts its one journey status reads from", async () => {
    const { rows } = await loadRequestList(journeyMember);
    const read = Object.fromEntries(
      rows.map((row) => [row.id, rowJourney({ ...row, createdAt: row.createdAt.toISOString() }).label]),
    );
    expect(read).toEqual({
      [journeyRequests.open]: "Open",
      [journeyRequests.newestDone]: "Done",
      [journeyRequests.measuringLater]: "Measuring",
      [journeyRequests.dueSoon]: "Measuring",
      [journeyRequests.overdue]: "Measuring",
      [journeyRequests.closedInProgress]: "Closed without a result",
      [journeyRequests.olderDone]: "Done",
    });
  });

  it("returns exactly each status view's Requests from the database", async () => {
    expect(ids(await page("done"))).toEqual([journeyRequests.olderDone]);
    expect(ids(await page("measuring"))).toEqual([
      journeyRequests.measuringLater,
      journeyRequests.dueSoon,
      journeyRequests.overdue,
    ]);
    expect(ids(await page("closed"))).toEqual([journeyRequests.closedInProgress]);
    expect(journeyOf(await page("closed"))).toEqual(["Closed without a result"]);
    const due = await page("due");
    expect(ids(due)).toEqual([journeyRequests.dueSoon, journeyRequests.overdue]);
    expect(due.map((row) => rowDue(row, journeyNow))).toMatchObject([
      { label: "Due in 2 days" },
      { label: "Overdue 8 days" },
    ]);
    expect(ids(await page("all"))).toEqual([
      journeyRequests.measuringLater,
      journeyRequests.dueSoon,
      journeyRequests.overdue,
      journeyRequests.closedInProgress,
      journeyRequests.olderDone,
    ]);
  });

  it("gives a Viewer every status view exactly as a member gets it", async () => {
    for (const view of ["done", "measuring", "closed", "due"] as const) {
      const { rows } = await loadOlderFinishedRequests(viewer, viewerDone[1], view, journeyNow);
      expect(ids(rows)).toEqual(ids((await loadOlderFinishedRequests(member, viewerDone[1], view, journeyNow)).rows));
    }
  });
});
