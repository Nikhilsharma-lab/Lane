/**
 * Plan item 1.16: the read-only GET route handlers. Each route is called
 * directly with a Request; identity comes from the faked session seam, so
 * the guards and the org scoping are exercised against
 * lane_test rows.
 *
 * ISOLATION: seeds its own Requests, Project and notifications inside the
 * shared org_test_a / org_test_b fixtures and removes them in afterAll.
 * Assertions use containment, never exact counts.
 */
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import type { WorkspacePermission } from "@/lib/role-rules";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  userId: null as string | null,
  orgId: null as string | null,
  role: null as WorkspacePermission | null,
}));
// The session seam answers null for anyone signed out.
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));

import { db, notifications, profiles, projects, requests } from "@/db";
import { GET as search } from "./search/route";
import { GET as notificationList } from "./notifications/route";
import { GET as unread } from "./notifications/unread/route";
import { GET as requestDetail } from "./requests/[id]/route";

const ORG = "org_test_a",
  OTHER_ORG = "org_test_b";
const ADMIN = "user_test_admin_a",
  MEMBER = "user_test_member_a",
  OTHER_ADMIN = "user_test_admin_b";
const VIEWER = "user_read_routes_viewer";
const MARK = `Read route probe ${randomUUID().slice(0, 8)}`;
const memberRequest = randomUUID(),
  secondRequest = randomUUID(),
  foreignRequest = randomUUID(),
  project = randomUUID();
const notificationIds = Array.from({ length: 8 }, () => randomUUID());

const actAs = (userId: string | null, role: typeof session.role = "member", orgId: string | null = ORG) => {
  session.userId = userId;
  session.orgId = orgId;
  session.role = role;
};
const get = (handler: (request: Request) => Promise<Response>, path: string, params: Record<string, string>) =>
  handler(new Request(`http://lane.test${path}?${new URLSearchParams(params)}`));

beforeAll(async () => {
  await db
    .insert(profiles)
    .values({ id: VIEWER, fullName: "Read Route Viewer", email: "read-route-viewer@test.local", role: "designer" })
    .onConflictDoNothing();
  await db.insert(requests).values([
    {
      id: memberRequest,
      orgId: ORG,
      title: `${MARK} member`,
      description: "Seeded by read-routes.test.ts",
      createdBy: MEMBER,
      reframedProblem: `${MARK} reframed problem`,
    },
    {
      id: secondRequest,
      orgId: ORG,
      title: `${MARK} second`,
      description: "Seeded by read-routes.test.ts",
      createdBy: VIEWER,
    },
    {
      id: foreignRequest,
      orgId: OTHER_ORG,
      title: `${MARK} foreign`,
      description: "Seeded by read-routes.test.ts",
      createdBy: OTHER_ADMIN,
    },
  ]);
  await db.insert(projects).values({ id: project, orgId: ORG, name: `${MARK} project`, createdBy: MEMBER });
  await db.insert(notifications).values([
    {
      id: notificationIds[0],
      userId: MEMBER,
      orgId: ORG,
      type: "request_picked_up",
      requestId: memberRequest,
      actorId: ADMIN,
    },
    { id: notificationIds[1], userId: MEMBER, orgId: ORG, type: "invite_accepted", requestId: null, actorId: ADMIN },
    {
      id: notificationIds[2],
      userId: MEMBER,
      orgId: OTHER_ORG,
      type: "request_done",
      requestId: foreignRequest,
      actorId: OTHER_ADMIN,
    },
    { id: notificationIds[3], userId: VIEWER, orgId: ORG, type: "invite_accepted", requestId: null, actorId: ADMIN },
    // #204: a read item has cleared, and a review ask is not For your information.
    {
      id: notificationIds[4],
      userId: MEMBER,
      orgId: ORG,
      type: "request_done",
      requestId: memberRequest,
      actorId: ADMIN,
      readAt: new Date(),
    },
    {
      id: notificationIds[5],
      userId: MEMBER,
      orgId: ORG,
      type: "review_requested",
      requestId: memberRequest,
      actorId: ADMIN,
    },
    {
      id: notificationIds[6],
      userId: VIEWER,
      orgId: ORG,
      type: "request_picked_up",
      requestId: secondRequest,
      actorId: ADMIN,
    },
    {
      id: notificationIds[7],
      userId: VIEWER,
      orgId: ORG,
      type: "comment_added",
      requestId: secondRequest,
      actorId: ADMIN,
      readAt: new Date(),
    },
  ]);
});
beforeEach(() => actAs(MEMBER));
afterAll(async () => {
  await db.delete(notifications).where(inArray(notifications.id, notificationIds));
  await db.delete(requests).where(inArray(requests.id, [memberRequest, secondRequest, foreignRequest]));
  await db.delete(projects).where(inArray(projects.id, [project]));
  await db.delete(profiles).where(inArray(profiles.id, [VIEWER]));
});

describe("GET /api/search", () => {
  it("refuses a signed-out caller with 401 and a mismatched workspace with 403", async () => {
    actAs(null, "member", null);
    expect((await get(search, "/api/search", { org: ORG, q: MARK })).status).toBe(401);
    actAs(OTHER_ADMIN, "admin", OTHER_ORG);
    expect((await get(search, "/api/search", { org: ORG, q: MARK })).status).toBe(403);
    expect((await get(search, "/api/search", { q: MARK })).status).toBe(400);
  });

  it("returns the workspace's matches only, private and uncacheable", async () => {
    const response = await get(search, "/api/search", { org: ORG, q: MARK });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json();
    expect(body.success).toBe(true);
    const ids = body.requests.items.map((item: { id: string }) => item.id);
    expect(ids).toContain(memberRequest);
    expect(ids).toContain(secondRequest);
    expect(ids).not.toContain(foreignRequest);
    expect(body.projects.items.map((item: { id: string }) => item.id)).toContain(project);
  });

  it("finds every Request and Project in the workspace for a Viewer, and rejects an invalid page", async () => {
    actAs(ADMIN, "viewer");
    const body = await (await get(search, "/api/search", { org: ORG, q: MARK })).json();
    expect(body.requests.items.map((item: { id: string }) => item.id).sort()).toEqual(
      [memberRequest, secondRequest].sort(),
    );
    expect(body.projects.items.map((item: { id: string }) => item.id)).toEqual([project]);
    expect((await get(search, "/api/search", { org: ORG, q: MARK, requestsPage: "-1" })).status).toBe(400);
  });
});

describe("GET /api/notifications", () => {
  it("refuses a signed-out caller with 401 and a mismatched workspace with 403", async () => {
    actAs(null, "member", null);
    expect((await get(notificationList, "/api/notifications", { org: ORG })).status).toBe(401);
    actAs(MEMBER, "member", OTHER_ORG);
    expect((await get(notificationList, "/api/notifications", { org: ORG })).status).toBe(403);
  });

  it("returns the caller's unread For-your-information items for this workspace only", async () => {
    const response = await get(notificationList, "/api/notifications", { org: ORG });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const rows = (await response.json()).forYourInformation as {
      id: string;
      requestNumber: number | null;
      reframedProblem: string | null;
      requestTitle: string | null;
    }[];
    const ids = rows.map((item) => item.id);
    expect(ids).toContain(notificationIds[0]);
    expect(ids).toContain(notificationIds[1]);
    expect(ids).not.toContain(notificationIds[2]);
    expect(ids).not.toContain(notificationIds[3]);
    expect(ids).not.toContain(notificationIds[4]);
    expect(ids).not.toContain(notificationIds[5]);
    // Plan item 2.7: the row reads "LAN-n · reframed problem", so the payload carries the saved code and the problem; an invite carries neither.
    const requestRow = rows.find((item) => item.id === notificationIds[0])!;
    expect(requestRow.requestNumber).toBeGreaterThan(0);
    expect(requestRow.reframedProblem).toBe(`${MARK} reframed problem`);
    expect(requestRow.requestTitle).toBe(`${MARK} member`);
    const inviteRow = rows.find((item) => item.id === notificationIds[1])!;
    expect(inviteRow).toMatchObject({ requestNumber: null, reframedProblem: null, requestTitle: null });
  });

  // #666 (spec #660): nobody's For your information is narrowed, so a Viewer has workspace-wide events too.
  it("shows a Viewer their unread items, a workspace-wide event included", async () => {
    actAs(VIEWER, "viewer");
    const ids = (await (await get(notificationList, "/api/notifications", { org: ORG })).json()).forYourInformation.map(
      (item: { id: string }) => item.id,
    );
    expect(ids.sort()).toEqual([notificationIds[3], notificationIds[6]].sort());
  });
});

describe("GET /api/notifications/unread", () => {
  it("refuses a signed-out caller with 401 and a mismatched workspace with 403", async () => {
    actAs(null, "member", null);
    expect((await get(unread, "/api/notifications/unread", { org: ORG })).status).toBe(401);
    actAs(OTHER_ADMIN, "admin", OTHER_ORG);
    expect((await get(unread, "/api/notifications/unread", { org: ORG })).status).toBe(403);
  });

  it("counts the bell's Needs-you items, and apart from them the unread For-your-information items visible in this workspace", async () => {
    const response = await get(unread, "/api/notifications/unread", { org: ORG });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const { count, unread: fyi } = await response.json();
    expect(count).toEqual(expect.any(Number));
    // At least the pickup and the invite (other files may leave rows for this shared member).
    expect(fyi).toBeGreaterThanOrEqual(2);
    actAs(VIEWER, "viewer");
    // No Needs-you items for a Viewer. The pickup and the invite; not the read comment.
    expect(await (await get(unread, "/api/notifications/unread", { org: ORG })).json()).toEqual({
      count: 0,
      unread: 2,
    });
  });
});

describe("GET /api/requests/[id]", () => {
  const detail = (id: string, params: Record<string, string> = { org: ORG }) =>
    requestDetail(new Request(`http://lane.test/api/requests/${id}?${new URLSearchParams(params)}`), {
      params: Promise.resolve({ id }),
    });

  it("refuses a signed-out caller with 401, no workspace with 400 and a mismatched workspace with 403", async () => {
    actAs(null, "member", null);
    expect((await detail(memberRequest)).status).toBe(401);
    actAs(MEMBER);
    expect((await detail(memberRequest, {})).status).toBe(400);
    actAs(OTHER_ADMIN, "admin", OTHER_ORG);
    expect((await detail(memberRequest)).status).toBe(403);
  });

  it("returns the Request with its comments and files, private and uncacheable", async () => {
    const response = await detail(memberRequest);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = await response.json();
    expect(body.request).toMatchObject({
      id: memberRequest,
      title: `${MARK} member`,
      reframedProblem: `${MARK} reframed problem`,
      status: "open",
    });
    expect(typeof body.request.createdAt).toBe("string");
    expect(body.comments).toEqual([]);
    expect(body.attachments).toEqual([]);
  });

  it("answers another workspace's Request and a malformed id with the same 404", async () => {
    const missing = await detail(foreignRequest);
    expect(missing.status).toBe(404);
    const body = await missing.json();
    const malformed = await detail("not-a-uuid");
    expect(malformed.status).toBe(404);
    expect(await malformed.json()).toEqual(body);
  });

  it("returns someone else's Request to a Viewer", async () => {
    actAs(ADMIN, "viewer");
    const response = await detail(memberRequest);
    expect(response.status).toBe(200);
    expect((await response.json()).request).toMatchObject({ id: memberRequest, title: `${MARK} member` });
  });
});
