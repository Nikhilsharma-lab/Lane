/**
 * #564: both list reads say which Request each row follows up (`followUpOf`), so the list can nest a follow-up under
 * its Original Request. No join and no extra read.
 *
 * ISOLATION: its own workspace, which the test database reset removes; every id is fresh, so a rerun adds rows apart.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { db, organizations, queryCounter, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { loadOlderFinishedRequests, loadRequestList } from "./requests";
import { MEMBER } from "./loaders-fixtures";

const ORG = "org_loaders_follow_ups";
const member: MemberAuth = { userId: MEMBER, orgId: ORG, role: "member" };
const ids = {
  newestDone: randomUUID(),
  original: randomUUID(),
  followUp: randomUUID(),
  secondFollowUp: randomUUID(),
  followUpOfFollowUp: randomUUID(),
  olderOriginal: randomUUID(),
  olderFollowUp: randomUUID(),
};

beforeAll(async () => {
  await db.insert(organizations).values({ id: ORG, name: "Loaders follow-ups", slug: ORG }).onConflictDoNothing();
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
      row(ids.secondFollowUp, 11, { status: "open", followUpOf: ids.original }),
    ]);
  await db
    .insert(requests)
    .values([
      row(ids.followUp, 12, { status: "open", followUpOf: ids.original }),
      row(ids.followUpOfFollowUp, 13, { status: "open", followUpOf: ids.secondFollowUp }),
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
      [ids.secondFollowUp]: ids.original,
      [ids.followUp]: ids.original,
      [ids.followUpOfFollowUp]: ids.secondFollowUp,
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
});
