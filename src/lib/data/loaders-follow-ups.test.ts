/**
 * #564: both list reads say which Request each row follows up (`followUpOf`), so the list can nest a follow-up under
 * its Original Request. No join and no extra read: a Guest's list still holds only the Requests they created, so a
 * follow-up of a Request they can't see names an original the list never has, and shows flat.
 *
 * ISOLATION: its own workspace, which the test database reset removes; every id is fresh, so a rerun adds rows apart.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db, organizations, profiles, queryCounter, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { loadOlderFinishedRequests, loadRequestList } from "./requests";
import { MEMBER } from "./loaders-fixtures";

const ORG = "org_loaders_follow_ups";
const GUEST = "user_loaders_follow_up_guest";
const member: MemberAuth = { userId: MEMBER, orgId: ORG, role: "member" };
const guest: MemberAuth = { userId: GUEST, orgId: ORG, role: "guest" };
const ids = {
  newestDone: randomUUID(),
  original: randomUUID(),
  followUp: randomUUID(),
  guestFollowUp: randomUUID(),
  followUpOfGuest: randomUUID(),
  olderOriginal: randomUUID(),
  olderFollowUp: randomUUID(),
};

beforeAll(async () => {
  await db.insert(organizations).values({ id: ORG, name: "Loaders follow-ups", slug: ORG }).onConflictDoNothing();
  await db
    .insert(profiles)
    .values({ id: GUEST, fullName: "Follow-up Guest", email: "follow-up-guest@test.local", role: "designer" })
    .onConflictDoNothing();
  const row = (id: string, at: number, facts: Partial<typeof requests.$inferInsert> = {}) => ({
    id,
    orgId: ORG,
    title: "Checkout drops at payment",
    description: "Seeded by loaders-follow-ups.test.ts",
    createdBy: MEMBER,
    status: "done" as const,
    createdAt: new Date(Date.UTC(2097, 0, at)),
    ...facts,
  });
  // Originals first: a follow-up always comes after its Original Request.
  await db
    .insert(requests)
    .values([
      row(ids.newestDone, 20),
      row(ids.original, 10),
      row(ids.olderOriginal, 2),
      row(ids.guestFollowUp, 11, { status: "open", createdBy: GUEST, followUpOf: ids.original }),
    ]);
  await db.insert(requests).values([
    row(ids.followUp, 12, { status: "open", followUpOf: ids.original }),
    // A Member's follow-up of the Guest's Request: the Guest didn't create it, so never sees it.
    row(ids.followUpOfGuest, 13, { status: "open", followUpOf: ids.guestFollowUp }),
    row(ids.olderFollowUp, 3, { followUpOf: ids.olderOriginal }),
  ]);
});

describe("follow-ups in the list reads (#564)", () => {
  it("gives each row of the list read the Request it follows up, in the same one statement", async () => {
    const { result, statements } = await queryCounter.measure(() => loadRequestList(member));
    expect(statements).toBeLessThanOrEqual(1);
    const followUpOf = Object.fromEntries(result.rows.map((row) => [row.id, row.followUpOf]));
    expect(followUpOf).toEqual({
      [ids.newestDone]: null,
      [ids.original]: null,
      [ids.guestFollowUp]: ids.original,
      [ids.followUp]: ids.original,
      [ids.followUpOfGuest]: ids.guestFollowUp,
      [ids.olderOriginal]: null,
      [ids.olderFollowUp]: ids.olderOriginal,
    });
  });

  it("gives older finished Requests read past the first page the same link", async () => {
    const { result, statements } = await queryCounter.measure(() => loadOlderFinishedRequests(member, ids.original));
    expect(statements).toBeLessThanOrEqual(1);
    expect(result.rows.map((row) => [row.id, row.followUpOf])).toEqual([
      [ids.olderFollowUp, ids.olderOriginal],
      [ids.olderOriginal, null],
    ]);
  });

  it("never gives a Guest a Request they can't see: their follow-up names an original their list doesn't hold", async () => {
    const { rows } = await loadRequestList(guest);
    expect(rows.map((row) => [row.id, row.followUpOf])).toEqual([[ids.guestFollowUp, ids.original]]);
    expect((await loadOlderFinishedRequests(guest, ids.guestFollowUp)).rows).toEqual([]);
  });
});
