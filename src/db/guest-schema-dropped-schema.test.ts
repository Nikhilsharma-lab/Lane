import { execFileSync } from "node:child_process";
import path from "node:path";
import { migrationPlan } from "@/test/migration-plan";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeScratch, type Scratch } from "../../scripts/cutover/test-kit";

/**
 * Migration 0066 (#668, spec #660, "Migration B"): the Guest-only schema goes. It refuses while any Guest submission,
 * Guest membership or Guest invitation is left, so the Guest delete script (scripts/guests/delete-guests.sql) runs
 * first. The test setup loads that file just before 0066, since the fixtures leave Guest rows in lane_test.
 */
const MIGRATION = "0066_drop_guest_schema.sql";
const MIGRATION_FILE = path.resolve(__dirname, "migrations", MIGRATION);
const DELETE_GUESTS = path.resolve(__dirname, "../../scripts/guests/delete-guests.sql");
const ORG = "org_guest_schema_dropped";
const ADMIN = "gsd_admin";

/** Runs a SQL file as the cutover kit runs a migration: psql, stopping at its first error. */
const runFile = (scratch: Scratch, file: string) =>
  execFileSync("psql", [scratch.url, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", file], {
    env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
    stdio: "pipe",
  });
/** What psql printed on its way out, or "" when the file ran. */
function stderrOf(scratch: Scratch, file: string): string {
  try {
    runFile(scratch, file);
    return "";
  } catch (error) {
    return String((error as { stderr: Buffer }).stderr);
  }
}

describe("lane_test after the reset", () => {
  it("deletes the Guest rows, then runs 0066, straight after 0065", () => {
    const plan = migrationPlan().map((file) => path.relative(path.resolve(__dirname, "../.."), file));
    const at = plan.indexOf("src/db/migrations/0065_viewers_subscribed.sql");
    expect(plan.slice(at, at + 3)).toEqual([
      "src/db/migrations/0065_viewers_subscribed.sql",
      "scripts/guests/delete-guests.sql",
      `src/db/migrations/${MIGRATION}`,
    ]);
  });
});

describe("0066 while Guest rows are left", () => {
  let scratch: Scratch;
  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0066" });
  }, 120_000);
  afterAll(async () => scratch?.drop());

  /** Every public column, index, constraint and trigger, to show a refusal changed nothing. */
  const catalog = async () =>
    (
      await scratch.sql<{ item: string }[]>`
        select 'column ' || table_name || '.' || column_name as item from information_schema.columns where table_schema = 'public'
        union all select 'index ' || indexname from pg_indexes where schemaname = 'public'
        union all select 'constraint ' || conname from pg_constraint where connamespace = 'public'::regnamespace
        union all select 'trigger ' || tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
          where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
        order by 1`
    ).map((row) => row.item);

  it("refuses with the fixtures' Guest rows, naming how many of each kind, and changes nothing", async () => {
    const before = await catalog();

    const stderr = stderrOf(scratch, MIGRATION_FILE);

    expect(stderr).toMatch(
      /0066 refuses while Guest rows are left: 4 Guest submission\(s\), 1 Guest member\(s\), 0 Guest invitation\(s\)\. Run the Guest delete script/,
    );
    expect(await catalog()).toEqual(before);
  });

  describe("after the deletion SQL", () => {
    beforeAll(async () => {
      runFile(scratch, DELETE_GUESTS);
      const sql = scratch.sql;
      await sql`insert into public.organizations (id, name, slug) values (${ORG}, 'Guest schema dropped', 'guest-schema-dropped')`;
      await sql`insert into public.profiles (id, full_name, email) values (${ADMIN}, 'Admin', 'admin@guest-schema-dropped.test'), ('gsd_guest', 'Guest', 'guest@guest-schema-dropped.test')`;
      await sql`insert into public.member (id, organization_id, user_id, role, created_at) values ('gsd_m1', ${ORG}, ${ADMIN}, 'admin', now())`;
    }, 60_000);

    // Each Guest row made since the script ran stops 0066 on its own, and goes once 0066 has refused.
    it.each([
      [
        "a Guest submission",
        "1 Guest submission(s), 0 Guest member(s), 0 Guest invitation(s)",
        `insert into public.requests (org_id, title, description, created_by, guest_submission) values ('${ORG}', 'Late', 'Filed by a Guest', 'gsd_guest', true)`,
        "delete from public.requests where guest_submission",
      ],
      [
        "a Guest member",
        "0 Guest submission(s), 1 Guest member(s), 0 Guest invitation(s)",
        `insert into public.member (id, organization_id, user_id, role, created_at) values ('gsd_m2', '${ORG}', 'gsd_guest', 'guest', now())`,
        "delete from public.member where role = 'guest'",
      ],
      [
        "a Guest invitation",
        "0 Guest submission(s), 0 Guest member(s), 1 Guest invitation(s)",
        `insert into public.invitation (id, organization_id, email, role, status, expires_at, inviter_id) values ('gsd_i1', '${ORG}', 'late@guest-schema-dropped.test', 'guest', 'canceled', now(), '${ADMIN}')`,
        "delete from public.invitation where role = 'guest'",
      ],
    ])("refuses while %s is left", async (_, counts, insert, remove) => {
      await scratch.sql.unsafe(insert);
      const before = await catalog();

      expect(stderrOf(scratch, MIGRATION_FILE)).toContain(`0066 refuses while Guest rows are left: ${counts}.`);
      expect(await catalog()).toEqual(before);
      await scratch.sql.unsafe(remove);
    });

    it("applies once none is left", async () => {
      expect(stderrOf(scratch, MIGRATION_FILE)).toBe("");
    });
  });
});
