import { execFileSync } from "node:child_process";
import path from "node:path";
import { migrationPlan } from "@/test/migration-plan";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeScratch, type Scratch } from "../../scripts/cutover/test-kit";
import { keysAndTriggers, rowCounts, schema, tableDigests } from "../../scripts/cutover/test-kit-catalog";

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

describe("0066 on a database at 0065, after the deletion SQL", () => {
  let scratch: Scratch;
  let before: {
    schema: string[];
    keys: string[];
    functions: string[];
    reasons: string[];
    rows: Record<string, string>;
  };

  /** Every public function by name, arguments and a digest of its definition. */
  const functions = async () =>
    (
      await scratch.sql<{ line: string }[]>`
        select format('function %s(%s) %s', p.proname, pg_get_function_identity_arguments(p.oid), md5(pg_get_functiondef(p.oid))) as line
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prokind = 'f' order by 1`
    ).map((row) => row.line);
  const reasons = async () =>
    (
      await scratch.sql<{ label: string }[]>`
        select e.enumlabel as label from pg_enum e join pg_type t on t.oid = e.enumtypid
        where t.typname = 'subscription_reason' and t.typnamespace = 'public'::regnamespace order by e.enumsortorder`
    ).map((row) => row.label);
  const gone = (lines: string[], others: string[]) => lines.filter((line) => !others.includes(line));

  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0066" });
    runFile(scratch, DELETE_GUESTS);
    before = {
      schema: await schema(scratch.sql, { constraints: true }),
      keys: await keysAndTriggers(scratch.sql),
      functions: await functions(),
      reasons: await reasons(),
      rows: rowCounts(await tableDigests(scratch.sql)),
    };
    runFile(scratch, MIGRATION_FILE);
  }, 120_000);
  afterAll(async () => scratch?.drop());

  it("drops the three columns, their checks, key and index, and adds the check on notifications", async () => {
    const after = await schema(scratch.sql, { constraints: true });

    expect(gone(before.schema, after)).toEqual([
      "column requests.guest_submission",
      "column requests.taken_on_at",
      "column requests.taken_on_by",
      "constraint requests_guest_submission_waiting_check",
      "constraint requests_taken_on_by_fkey",
      "constraint requests_taken_on_check",
      "index requests_guest_waiting_idx",
    ]);
    expect(gone(after, before.schema)).toEqual(["constraint notifications_retired_guest_kind_check"]);
  });

  it("drops the Guest submission's trigger and the count on taking on, and counts every new Request", async () => {
    const after = await keysAndTriggers(scratch.sql);

    expect(gone(before.keys, after)).toEqual([
      expect.stringMatching(/^foreign key requests requests_taken_on_by_fkey /),
      expect.stringMatching(/^internal triggers profiles \d+$/),
      expect.stringMatching(/^internal triggers requests \d+$/),
      expect.stringMatching(/^trigger requests count_free_request_created O .* WHEN \(\(NOT new\.guest_submission\)\)/),
      expect.stringMatching(/^trigger requests count_free_request_taken_on /),
      expect.stringMatching(/^trigger requests protect_guest_submission /),
    ]);
    expect(gone(after, before.keys)).toEqual([
      expect.stringMatching(/^internal triggers profiles \d+$/),
      expect.stringMatching(/^internal triggers requests \d+$/),
      "trigger requests count_free_request_created O CREATE TRIGGER count_free_request_created AFTER INSERT ON public.requests FOR EACH ROW EXECUTE FUNCTION count_free_request()",
    ]);
  });

  it("drops protect_guest_submission, rebuilds the three subscription functions, and takes guest_submitted out of the reasons", async () => {
    const after = await functions();

    expect(gone(before.functions, after)).toEqual([
      expect.stringMatching(/^function protect_guest_submission\(\) /),
      expect.stringMatching(/^function request_subscribers\(org text, request uuid\) /),
      expect.stringMatching(/^function subscribe_filer\(\) /),
      expect.stringMatching(
        /^function subscribe_to_request\(person text, org text, request uuid, reason subscription_reason\) /,
      ),
    ]);
    expect(gone(after, before.functions)).toEqual([
      expect.stringMatching(/^function request_subscribers\(/),
      expect.stringMatching(/^function subscribe_filer\(/),
      expect.stringMatching(/^function subscribe_to_request\(/),
    ]);
    expect(before.reasons).toContain("guest_submitted");
    expect(await reasons()).toEqual([
      "filed",
      "picked_up",
      "asked_to_review",
      "commented",
      "mentioned",
      "became_requester",
    ]);
    const [{ guestly }] = await scratch.sql<{ guestly: number }[]>`
      select count(*)::int as guestly from pg_proc p where p.pronamespace = 'public'::regnamespace
        and (p.prosrc like '%guest%' or p.prosrc like '%taken_on%')`;
    expect(guestly).toBe(0);
  });

  it("keeps every row", async () => {
    expect(rowCounts(await tableDigests(scratch.sql))).toEqual(before.rows);
  });

  describe("a Request filed after it", () => {
    const VIEWER = "gsd_viewer";
    let request: string;
    beforeAll(async () => {
      const sql = scratch.sql;
      await sql`insert into public.organizations (id, name, slug) values (${ORG}, 'Guest schema dropped', 'guest-schema-dropped')`;
      for (const [id, role] of [
        [ADMIN, "admin"],
        [VIEWER, "viewer"],
      ]) {
        await sql`insert into public.profiles (id, full_name, email) values (${id}, ${id}, ${id + "@example.test"})`;
        await sql`insert into public.member (id, organization_id, user_id, role, created_at) values (${ORG + ":" + id}, ${ORG}, ${id}, ${role}, now())`;
      }
      [{ id: request }] = await sql<{ id: string }[]>`
        insert into public.requests (org_id, title, description, created_by)
        values (${ORG}, 'Export is hard to find', 'Customers can''t find the export.', ${ADMIN}) returning id`;
    });

    it("counts one Free Request", async () => {
      const used = async () =>
        (
          await scratch.sql<
            { used: number }[]
          >`select free_requests_used as used from public.workspace_billing where org_id = ${ORG}`
        )[0]?.used;
      expect(await used()).toBe(1);
      await scratch.sql`insert into public.requests (org_id, title, description, created_by) values (${ORG}, 'Second', 'Another.', ${ADMIN})`;
      expect(await used()).toBe(2);
    });

    it("subscribes its filer, and a Viewer who comments on it", async () => {
      const subscribers = async () =>
        (
          await scratch.sql<
            { people: string[] }[]
          >`select public.request_subscribers(${ORG}, ${request}::uuid) as people`
        )[0].people;
      expect(await subscribers()).toEqual([ADMIN]);

      const [{ wrote }] = await scratch.sql<{ wrote: number }[]>`
        select public.subscribe_to_request(${VIEWER}, ${ORG}, ${request}::uuid, 'commented') as wrote`;

      expect(wrote).toBe(1);
      expect(await subscribers()).toEqual([ADMIN, VIEWER]);
    });

    it.each(["taken_on", "guest_submitted"])("refuses a %s notification", async (kind) => {
      await expect(
        scratch.sql`insert into public.notifications (user_id, org_id, type, request_id, actor_id)
          values (${VIEWER}, ${ORG}, ${kind}::public.notification_type, ${request}::uuid, ${ADMIN})`,
      ).rejects.toThrow(/notifications_retired_guest_kind_check/);
    });

    it("still takes the kinds Lane writes", async () => {
      await expect(
        scratch.sql`insert into public.notifications (user_id, org_id, type, request_id, actor_id)
          values (${VIEWER}, ${ORG}, 'comment_added', ${request}::uuid, ${ADMIN})`,
      ).resolves.toBeDefined();
    });
  });
});
