import postgres from "postgres";
import { requireTestDatabase } from "@/test/test-database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Migration 0056: the AI review limit and the Inbox email pause, moved from Upstash Redis into Lane's Postgres. Both
 * tables are the server's alone, and the pause is at most one row.
 */
let sql: ReturnType<typeof postgres>;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(new URL(process.env.DATABASE_URL!).toString(), { max: 1, onnotice: () => {} });
  await sql`delete from inbox_email_pause`;
});
afterAll(async () => {
  await sql`delete from inbox_email_pause`;
  await sql`delete from ai_review_attempts where user_id = 'schema_test_person'`;
  await sql.end();
});

describe("ai_review_attempts and inbox_email_pause", () => {
  it("records a review with only the person and the time, for any user id", async () => {
    await sql`insert into ai_review_attempts (user_id) values ('schema_test_person')`;
    const [row] = await sql`select * from ai_review_attempts where user_id = 'schema_test_person'`;
    expect(Object.keys(row).sort()).toEqual(["attempted_at", "id", "user_id"]);
    await expect(sql`insert into ai_review_attempts (user_id) values (null)`).rejects.toMatchObject({ code: "23502" });
  });

  it("keeps at most one pause", async () => {
    await sql`insert into inbox_email_pause (paused_until) values ('2026-12-05T00:00:00Z')`;
    await expect(
      sql`insert into inbox_email_pause (paused_until) values ('2026-12-06T00:00:00Z')`,
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      sql`insert into inbox_email_pause (id, paused_until) values (false, '2026-12-06T00:00:00Z')`,
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("is closed to every database role but the app's", async () => {
    expect(
      await sql`select relname, relrowsecurity from pg_class where relname in ('ai_review_attempts', 'inbox_email_pause') order by relname`,
    ).toEqual([
      { relname: "ai_review_attempts", relrowsecurity: true },
      { relname: "inbox_email_pause", relrowsecurity: true },
    ]);
    expect(
      await sql`select grantee from information_schema.role_table_grants where table_name in ('ai_review_attempts', 'inbox_email_pause') and grantee in ('PUBLIC','anon','authenticated')`,
    ).toEqual([]);
  });
});
