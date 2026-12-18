// The demo seed against the schema as it stands (spec #660: three roles, nobody files for free). It writes
// Copperline in a transaction that is rolled back, so no other test finds it.
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { REQUESTS, seed } from "./demo-write";

const sql = postgres(process.env.DATABASE_URL ?? "", { max: 1, onnotice: () => {} });
afterAll(() => sql.end());

class RolledBack extends Error {}

describe("the demo seed", () => {
  it("writes Copperline: three roles, and every Request filed by an Admin or Member with a Goal or a reason", async () => {
    let seen: { roles: string[]; requests: number; comments: number; viewersFiled: number; bare: number } | null = null;
    await sql
      .begin(async (tx) => {
        const { orgId, comments } = await seed(tx, "a-made-up-password");
        const roles = await tx`select distinct role from member where organization_id = ${orgId} order by role`;
        const [counts] = await tx`
          select count(*)::int as requests,
            count(*) filter (where m.role not in ('admin', 'member'))::int as "viewersFiled",
            count(*) filter (where r.expected_impact is null and r.no_measurable_impact_reason is null)::int as bare
          from requests r join member m on m.organization_id = r.org_id and m.user_id = r.created_by
          where r.org_id = ${orgId}`;
        const [{ written }] = await tx`
          select count(*)::int as written from comments c join requests r on r.id = c.request_id
          where r.org_id = ${orgId}`;
        expect(written).toBe(comments);
        seen = {
          roles: roles.map((row) => row.role),
          requests: counts.requests,
          comments,
          viewersFiled: counts.viewersFiled,
          bare: counts.bare,
        };
        throw new RolledBack();
      })
      .catch((error) => {
        if (!(error instanceof RolledBack)) throw error;
      });

    expect(seen).toEqual({
      roles: ["admin", "member", "viewer"],
      requests: REQUESTS.length,
      comments: expect.any(Number),
      viewersFiled: 0,
      bare: 0,
    });
    const [left] = await sql`select 1 from organizations where slug = 'copperline-demo'`;
    expect(left).toBeUndefined();
  });
});
