/**
 * #717 (decision 2 on spec #715): the list read's grouped count is exact for Open and In progress past the list's cap.
 * ISOLATION: seeds its own workspace and removes it, with its Requests, in the test.
 */
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

// "server-only" is Next's build-time marker; Vitest cannot resolve it, so the loaders get an empty module.
vi.mock("server-only", () => ({}));

import { db, queryCounter, organizations, requests } from "@/db";
import type { MemberAuth } from "@/lib/auth-guard";
import { MAX_REQUESTS_QUERY, loadRequestList } from "./requests";
import { MEMBER } from "./loaders-fixtures";

describe("loadRequestList's counts past the cap", () => {
  it("counts Open and In progress exactly past the list's cap, with no finished Request to carry the counts (#717)", async () => {
    const org = "org_loaders_capped";
    const reader: MemberAuth = { userId: MEMBER, orgId: org, role: "member" };
    const ids = Array.from({ length: MAX_REQUESTS_QUERY + 5 }, () => randomUUID());
    await db.insert(organizations).values({ id: org, name: "Loaders capped", slug: "loaders-capped" });
    try {
      await db.insert(requests).values(
        ids.map((id, index) => ({
          id,
          orgId: org,
          title: `Loader capped ${index}`,
          description: "Seeded by loaders-lists-capped.test.ts",
          createdBy: MEMBER,
          ...(index < 3 ? { status: "in_progress" as const, assignedTo: MEMBER } : {}),
        })),
      );
      const { result, statements } = await queryCounter.measure(() => loadRequestList(reader));
      expect(statements).toBeLessThanOrEqual(2);
      expect(result.activeCapped).toBe(true);
      expect(result.rows).toHaveLength(MAX_REQUESTS_QUERY);
      expect(result.statusCounts).toMatchObject({
        open: MAX_REQUESTS_QUERY + 2,
        in_progress: 3,
        done: 0,
        projects: { none: { open: MAX_REQUESTS_QUERY + 2, in_progress: 3 } },
      });
    } finally {
      await db.delete(requests).where(inArray(requests.id, ids));
      await db.delete(organizations).where(inArray(organizations.id, [org]));
    }
  });
});
