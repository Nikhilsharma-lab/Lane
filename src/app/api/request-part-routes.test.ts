/**
 * Decision 8.15: the Request page reads its Journey, Iterations of this problem and Reviewers through GET read routes,
 * so a save pressed as the page opens never waits behind them (Next sends Server Actions one at a time). Each route is
 * called directly with a Request; identity comes from the faked session seam, so the guards, the workspace scoping,
 * and the Viewer's read-only answers are exercised against lane_test rows.
 *
 * ISOLATION: seeds its own Requests inside the shared org_test_a / org_test_b fixtures and removes them in afterAll.
 */
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  userId: null as string | null,
  orgId: null as string | null,
  role: null as "admin" | "member" | "viewer" | null,
}));
// The session seam answers null for anyone signed out.
vi.mock("@/lib/session", () => ({ readSession: async () => (session.userId ? { ...session } : null) }));

import { db, profiles, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { readRequestJourneyFor } from "@/lib/data/request-journey";
import { readReviewsFor } from "@/lib/data/request-reviews";
import { readSameProblemFor } from "@/lib/data/request-same-problem";
import { GET as journey } from "./requests/[id]/journey/route";
import { GET as reviews } from "./requests/[id]/reviews/route";
import { GET as sameProblem } from "./requests/[id]/same-problem/route";

const ORG = "org_test_a",
  OTHER_ORG = "org_test_b";
const MEMBER = "user_test_member_a",
  OTHER_ADMIN = "user_test_admin_b";
const VIEWER = "user_request_parts_viewer";
const memberRequest = randomUUID(),
  viewerRequest = randomUUID(),
  foreignRequest = randomUUID();

const actAs = (userId: string | null, role: typeof session.role = "member", orgId: string | null = ORG) => {
  Object.assign(session, { userId, role, orgId });
};
type Handler = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const parts: [string, Handler, (auth: MemberAuth, id: string) => Promise<unknown>][] = [
  ["journey", journey, readRequestJourneyFor],
  ["same-problem", sameProblem, readSameProblemFor],
  ["reviews", reviews, readReviewsFor],
];
const read = (handler: Handler, id: string, params: Record<string, string> = { org: ORG }) =>
  handler(new Request(`http://lane.test/api/requests/${id}/part?${new URLSearchParams(params)}`), {
    params: Promise.resolve({ id }),
  });
const body = async (handler: Handler, id: string) => {
  const response = await read(handler, id);
  expect(response.status).toBe(200);
  return response.json();
};
/** Whether a value holds a Date anywhere: JSON would turn it into a string the page doesn't expect. */
const holdsDate = (value: unknown): boolean =>
  value instanceof Date ||
  (typeof value === "object" && value !== null && Object.values(value).some((item) => holdsDate(item)));

beforeAll(async () => {
  await db
    .insert(profiles)
    .values({
      id: VIEWER,
      fullName: "Request Parts Viewer",
      email: "request-parts-viewer@test.local",
      role: "designer",
    })
    .onConflictDoNothing();
  await db.insert(requests).values([
    { id: memberRequest, orgId: ORG, title: "Parts member", description: "Seeded", createdBy: MEMBER },
    { id: viewerRequest, orgId: ORG, title: "Parts viewer", description: "Seeded", createdBy: VIEWER },
    { id: foreignRequest, orgId: OTHER_ORG, title: "Parts foreign", description: "Seeded", createdBy: OTHER_ADMIN },
  ]);
});
beforeEach(() => actAs(MEMBER));
afterAll(async () => {
  await db.delete(requests).where(inArray(requests.id, [memberRequest, viewerRequest, foreignRequest]));
  await db.delete(profiles).where(inArray(profiles.id, [VIEWER]));
});

describe.each(parts)("GET /api/requests/[id]/%s", (_part, handler, loader) => {
  it("refuses a signed-out caller with 401, no workspace with 400, and a forged or stale workspace with 403", async () => {
    actAs(null, "member", null);
    expect((await read(handler, memberRequest)).status).toBe(401);
    actAs(MEMBER);
    expect((await read(handler, memberRequest, {})).status).toBe(400);
    // The page names a workspace the session isn't in: another person's, or one this tab no longer has.
    expect((await read(handler, memberRequest, { org: OTHER_ORG })).status).toBe(403);
    actAs(OTHER_ADMIN, "admin", OTHER_ORG);
    const forged = await read(handler, memberRequest);
    expect(forged.status).toBe(403);
    expect(await forged.json()).toMatchObject({ code: "WORKSPACE_CHANGED" });
  });

  it("answers the page's part, private and uncacheable, exactly as the loader read it", async () => {
    const response = await read(handler, memberRequest);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const loaded = await loader({ userId: MEMBER, orgId: ORG, role: "member" }, memberRequest);
    expect(holdsDate(loaded)).toBe(false);
    expect(await response.json()).toEqual(JSON.parse(JSON.stringify(loaded)));
  });

  it("answers another workspace's Request and a malformed id with the same 404", async () => {
    const foreign = await read(handler, foreignRequest);
    expect(foreign.status).toBe(404);
    expect((await read(handler, "not-a-uuid")).status).toBe(404);
  });
});

describe("a Viewer reads everything and is offered nothing to change", () => {
  beforeEach(() => actAs(VIEWER, "viewer"));

  it("Reviewers: no add, invite or remove, even on a Request they filed before they were a Viewer", async () => {
    for (const id of [memberRequest, viewerRequest])
      expect(await body(reviews, id)).toMatchObject({
        requestId: id,
        canAdd: false,
        canInvite: false,
        canRemove: false,
      });
  });

  it("Same problem: the section, with nothing to change", async () => {
    expect(await body(sameProblem, memberRequest)).toMatchObject({ canChange: false });
  });

  it("Journey: every action refused, with the Viewer's reason", async () => {
    const { release, outcome } = await body(journey, memberRequest);
    for (const actions of [release.actions, outcome.actions] as Record<string, { allowed: boolean }>[])
      expect(Object.values(actions).every((action) => !action.allowed)).toBe(true);
  });
});
