import postgres from "postgres";
import { requireTestDatabase } from "@/test/test-database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Migration 0063 (#622, spec #620): the Inbox's new kinds, including `mentioned`, which the mentions ticket writes.
 * Items stored before it (src/test/notification-kinds-fixtures.sql) are left as they were.
 */
const ORG = "org_notification_kinds";
const REQUEST = "00000000-0000-4000-8000-000000000631";
const KINDS = ["mentioned", "release_recorded", "request_closed", "handed_over", "taken_on", "guest_submitted"];
let sql: ReturnType<typeof postgres>;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await sql.end();
});

describe("migration 0063", () => {
  it("adds the six new kinds, each one public.notify can write", async () => {
    for (const kind of KINDS)
      expect(
        await sql`select public.notify(array['kinds_requester'], ${ORG}, ${kind}::notification_type, ${REQUEST}, 'kinds_reviewer') as sent`,
      ).toEqual([{ sent: 1 }]);
    const written = await sql<{ type: string }[]>`
      select type::text from notifications where org_id = ${ORG} and type::text = any(${KINDS}) order by type`;
    expect(written.map((row) => row.type)).toEqual([...KINDS].sort());
  });

  it("leaves the items stored before it untouched", async () => {
    expect(
      await sql`
        select id, user_id, type::text, actor_id, detail, read_at, created_at from notifications
        where org_id = ${ORG} and type::text <> all(${KINDS})
        order by id`,
    ).toEqual([
      {
        id: "00000000-0000-4000-8000-000000000632",
        user_id: "kinds_requester",
        type: "comment_added",
        actor_id: "kinds_reviewer",
        detail: null,
        read_at: null,
        created_at: new Date("2026-12-01T09:00:00Z"),
      },
      {
        id: "00000000-0000-4000-8000-000000000633",
        user_id: "kinds_requester",
        type: "review_concern",
        actor_id: "kinds_reviewer",
        detail: "Too risky",
        read_at: new Date("2026-12-02T10:00:00Z"),
        created_at: new Date("2026-12-01T09:30:00Z"),
      },
    ]);
  });
});
