/**
 * #635: a Request opened from a link or after a reload steps through the Requests list's default order: the Requests
 * the reader may see, grouped by status (Open, In progress, Done, Measuring, Closed), newest first, a follow-up after
 * its Original Request when both are in the same group.
 *
 * ISOLATION: its own workspace, which the test database reset removes; every Request id is fresh.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db, organizations, profiles, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { addMembers } from "@/test/member-fixtures";
import { loadDefaultRequestOrder } from "./request-default-order";

const ORG = "org_request_default_order";
const MINA = "user_default_order_mina",
  GUS = "user_default_order_gus";
const member: MemberAuth = { userId: MINA, orgId: ORG, role: "member" };
const viewer: MemberAuth = { userId: "user_default_order_vic", orgId: ORG, role: "viewer" };
const guest: MemberAuth = { userId: GUS, orgId: ORG, role: "guest" };
const ids = {
  oldOpen: randomUUID(),
  newOpen: randomUUID(),
  followUpOfOldOpen: randomUUID(),
  working: randomUUID(),
  done: randomUUID(),
  measuring: randomUUID(),
  closed: randomUUID(),
  guestOpen: randomUUID(),
};

beforeAll(async () => {
  await db.insert(organizations).values({ id: ORG, name: "Default order", slug: ORG }).onConflictDoNothing();
  await db
    .insert(profiles)
    .values([
      { id: MINA, fullName: "Mina Member", email: "default-order-mina@test.local" },
      { id: GUS, fullName: "Gus Guest", email: "default-order-gus@test.local" },
    ])
    .onConflictDoNothing();
  await addMembers(ORG, { [MINA]: "member", [GUS]: "guest", user_default_order_vic: "viewer" });
  const row = (id: string, day: number, facts: Partial<typeof requests.$inferInsert> = {}) => ({
    id,
    orgId: ORG,
    title: `Request ${day}`,
    description: "Seeded by request-default-order.test.ts",
    createdBy: MINA,
    createdAt: new Date(Date.UTC(2097, 2, day)),
    ...facts,
  });
  const fact = {
    exposureDate: "2097-03-02",
    audience: "All shoppers",
    evidence: "Rollout log",
    dueDate: "2097-04-02",
    startDate: "2097-03-02",
    windowKind: "relative" as const,
  };
  const releaseState = {
    version: 1 as const,
    ownerId: MINA,
    release: fact,
    history: [
      {
        operationId: randomUUID(),
        fingerprint: "a".repeat(64),
        actorId: MINA,
        at: "2097-03-02T00:00:00Z",
        input: {
          kind: "release" as const,
          exposureDate: "2097-03-02",
          evidence: "Rollout log",
          audienceConfirmed: true as const,
        },
        previousRelease: null,
        release: fact,
        previousOwnerId: MINA,
        ownerId: MINA,
        revision: 1,
      },
    ],
  };
  const noResult = {
    version: 1,
    kind: "exception",
    reasonCode: "rolled_back",
    reason: "Rolled back",
    actorId: MINA,
    ownerId: MINA,
    closedAt: "2097-03-03T00:00:00Z",
    operationId: randomUUID(),
    fingerprint: "a".repeat(64),
    release: null,
    revision: 1,
  } as const;
  await db
    .insert(requests)
    .values([
      row(ids.closed, 1, { status: "in_progress", assignedTo: MINA, exceptionClosure: noResult }),
      row(ids.measuring, 2, { status: "done", releaseState }),
      row(ids.oldOpen, 3),
      row(ids.done, 4, { status: "done" }),
      row(ids.working, 5, { status: "in_progress", assignedTo: MINA }),
      row(ids.newOpen, 6),
      row(ids.guestOpen, 7, { createdBy: GUS, guestSubmission: true }),
    ]);
  await db.insert(requests).values(row(ids.followUpOfOldOpen, 8, { followUpOf: ids.oldOpen }));
});

describe("the Request page's default order (#635)", () => {
  it("groups the Requests the reader may see by status, newest first, a follow-up after its original", async () => {
    const order = await loadDefaultRequestOrder(member);
    expect(order).toEqual([
      ids.guestOpen,
      ids.newOpen,
      ids.oldOpen,
      ids.followUpOfOldOpen,
      ids.working,
      ids.done,
      ids.measuring,
      ids.closed,
    ]);
    expect(await loadDefaultRequestOrder(viewer)).toEqual(order);
  });

  it("gives a Guest only the Requests they filed", async () => {
    expect(await loadDefaultRequestOrder(guest)).toEqual([ids.guestOpen]);
  });
});
