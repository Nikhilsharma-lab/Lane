import { execFileSync } from "node:child_process";
import path from "node:path";
import { migrationPlan } from "@/test/migration-plan";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeScratch, type Scratch } from "../../scripts/cutover/test-kit";
import { keysAndTriggers, rowCounts, schema, tableDigests } from "../../scripts/cutover/test-kit-catalog";

/**
 * Migration 0065 (#661, spec #660, "Migration A"): a Viewer is subscribed to a Request the way Admins and Members are.
 * Their own comment subscribes them, even after Unsubscribe; a mention subscribes them only when they have no row yet.
 * It changes public.subscribe_to_request and nothing else, and subscribes nobody for what happened before it.
 */
const MIGRATION = "0065_viewers_subscribed.sql";
const MIGRATION_FILE = path.resolve(__dirname, "migrations", MIGRATION);
const ORG = "org_viewers_subscribed";
const MEMBER = "vs_member";
const VIEWER = "vs_viewer";
const UNSUBSCRIBED_VIEWER = "vs_unsubscribed_viewer";
const COMMENTED_VIEWER = "vs_commented_viewer";

describe("lane_test after the reset", () => {
  it("runs 0065 straight after 0064", () => {
    const names = migrationPlan().map((file) => path.basename(file));
    const at = names.indexOf("0064_notification_settings.sql");
    expect(names.slice(at, at + 2)).toEqual(["0064_notification_settings.sql", MIGRATION]);
  });
});

describe("0065 on a database at 0064", () => {
  let scratch: Scratch;
  let request: string;

  beforeEach(async () => {
    scratch = await makeScratch({ stopBefore: "0065" });
    const sql = scratch.sql;
    await sql`insert into public.organizations (id, name, slug) values (${ORG}, 'Viewers subscribed', 'viewers-subscribed')`;
    for (const [id, role] of [
      [MEMBER, "member"],
      [VIEWER, "viewer"],
      [UNSUBSCRIBED_VIEWER, "viewer"],
      [COMMENTED_VIEWER, "viewer"],
    ]) {
      await sql`insert into public.profiles (id, full_name, email) values (${id}, ${id}, ${id + "@example.test"})`;
      await sql`insert into public.member (id, organization_id, user_id, role, created_at) values (${ORG + ":" + id}, ${ORG}, ${id}, ${role}, now())`;
    }
    [{ id: request }] = await sql<{ id: string }[]>`
      insert into public.requests (org_id, title, description, created_by)
      values (${ORG}, 'Export is hard to find', 'Customers can''t find the export.', ${MEMBER}) returning id`;
    // A Viewer who unsubscribed, and one who commented before 0065 (a Member then, made a Viewer later).
    await sql`insert into public.request_subscriptions (org_id, request_id, user_id, state) values (${ORG}, ${request}, ${UNSUBSCRIBED_VIEWER}, 'unsubscribed')`;
    await sql`insert into public.comments (request_id, author_id, body) values (${request}, ${COMMENTED_VIEWER}, 'Before 0065')`;
  }, 120_000);
  afterEach(async () => scratch?.drop());

  /** Runs the file as the cutover kit does: psql, stopping at its first error. */
  const run0065 = () =>
    execFileSync("psql", [scratch.url, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", MIGRATION_FILE], {
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      stdio: "pipe",
    });
  const subscribe = async (person: string, reason: "commented" | "mentioned") => {
    const [{ wrote }] = await scratch.sql<{ wrote: number }[]>`
      select public.subscribe_to_request(${person}, ${ORG}, ${request}::uuid, ${reason}::public.subscription_reason) as wrote`;
    return wrote;
  };
  const stateOf = async (person: string) =>
    (
      await scratch.sql<{ state: string }[]>`
        select state from public.request_subscriptions where org_id = ${ORG} and request_id = ${request} and user_id = ${person}`
    )[0]?.state ?? "no row";
  /** Every public function by name, arguments and a digest of its definition. */
  const functions = async () =>
    (
      await scratch.sql<{ line: string }[]>`
        select format('function %s(%s) %s', p.proname, pg_get_function_identity_arguments(p.oid), md5(pg_get_functiondef(p.oid))) as line
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prokind = 'f' order by 1`
    ).map((row) => row.line);

  it("subscribes a Viewer for their comment, and for a mention when they have no row", async () => {
    // Before 0065, a Viewer's comment and a mention of them subscribe nobody.
    expect(await subscribe(VIEWER, "commented")).toBe(0);
    expect(await subscribe(VIEWER, "mentioned")).toBe(0);
    expect(await stateOf(VIEWER)).toBe("no row");

    run0065();

    expect(await subscribe(VIEWER, "mentioned")).toBe(1);
    expect(await stateOf(VIEWER)).toBe("subscribed");
    await scratch.sql`delete from public.request_subscriptions where user_id = ${VIEWER}`;
    expect(await subscribe(VIEWER, "commented")).toBe(1);
    expect(await stateOf(VIEWER)).toBe("subscribed");
  });

  it("leaves a Viewer who unsubscribed unsubscribed after a mention; their own comment subscribes them again", async () => {
    run0065();

    expect(await subscribe(UNSUBSCRIBED_VIEWER, "mentioned")).toBe(0);
    expect(await stateOf(UNSUBSCRIBED_VIEWER)).toBe("unsubscribed");
    expect(await subscribe(UNSUBSCRIBED_VIEWER, "commented")).toBe(1);
    expect(await stateOf(UNSUBSCRIBED_VIEWER)).toBe("subscribed");
  });

  it("changes subscribe_to_request and nothing else, and subscribes nobody for an earlier comment", async () => {
    const before = {
      schema: await schema(scratch.sql, { constraints: true }),
      keys: await keysAndTriggers(scratch.sql),
      functions: await functions(),
      rows: rowCounts(await tableDigests(scratch.sql)),
    };

    run0065();

    const after = await functions();
    const changed = (lines: string[], others: string[]) => lines.filter((line) => !others.includes(line));
    expect(changed(after, before.functions)).toEqual([
      expect.stringMatching(
        /^function subscribe_to_request\(person text, org text, request uuid, reason subscription_reason\) /,
      ),
    ]);
    expect(changed(before.functions, after)).toEqual([expect.stringMatching(/^function subscribe_to_request\(/)]);
    expect(await schema(scratch.sql, { constraints: true })).toEqual(before.schema);
    expect(await keysAndTriggers(scratch.sql)).toEqual(before.keys);
    expect(rowCounts(await tableDigests(scratch.sql))).toEqual(before.rows);
    expect(await stateOf(COMMENTED_VIEWER)).toBe("no row");
  });
});
