import postgres from "postgres";
import { requireTestDatabase } from "@/test/test-database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Migration 0063 (#622, spec #620): the Inbox's new kinds, including `mentioned`, which the mentions ticket writes.
 * Items stored before it (src/test/notification-kinds-fixtures.sql) are left as they were. Since 0066 (#668) the two
 * Guest kinds, taken_on and guest_submitted, stay in the type and a check refuses them
 * (src/db/guest-schema-dropped-schema.test.ts).
 */
const ORG = "org_notification_kinds";
const REQUEST = "00000000-0000-4000-8000-000000000631";
const KINDS = ["mentioned", "release_recorded", "request_closed", "handed_over", "taken_on", "guest_submitted"];
const WRITTEN = ["mentioned", "release_recorded", "request_closed", "handed_over"];
let sql: ReturnType<typeof postgres>;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await sql.end();
});

describe("migration 0063", () => {
  it("adds the six new kinds, and public.notify writes each one Lane still writes", async () => {
    const labels = await sql<{ label: string }[]>`
      select enumlabel as label from pg_enum where enumtypid = 'public.notification_type'::regtype`;
    expect(labels.map((row) => row.label)).toEqual(expect.arrayContaining(KINDS));
    for (const kind of WRITTEN)
      expect(
        await sql`select public.notify(array['kinds_requester'], ${ORG}, ${kind}::notification_type, ${REQUEST}, 'kinds_reviewer') as sent`,
      ).toEqual([{ sent: 1 }]);
    const written = await sql<{ type: string }[]>`
      select type::text from notifications where org_id = ${ORG} and type::text = any(${KINDS}) order by type`;
    expect(written.map((row) => row.type)).toEqual([...WRITTEN].sort());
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
