import postgres from "postgres";
import { requireTestDatabase } from "@/test/test-database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeScratch, type Scratch } from "../../scripts/cutover/test-kit";

/**
 * Migration 0062 (#621): each Request's subscriber list, one row per person per Request per workspace, subscribed or
 * unsubscribed. It backfills existing Requests once (src/test/request-subscriptions-fixtures.sql) with the Requester
 * after any handover, the Guest submitter, whoever picked it up, the member Reviewers and every past commenter, each
 * only while they can still see the Request and never a Viewer. The Guest delete script and 0066 (#668) remove the
 * Guest submissions from lane_test, so the Guest backfill is checked on a scratch database stopped before 0066.
 */
const ORG = "org_subscriptions_backfill";
const PLAIN = "00000000-0000-4000-8000-000000000621";
const HANDED_OVER = "00000000-0000-4000-8000-000000000622";
const GUEST_TAKEN_ON = "00000000-0000-4000-8000-000000000623";
const GUEST_WAITING = "00000000-0000-4000-8000-000000000624";
const REVIEWER_REMOVED = "00000000-0000-4000-8000-000000000625";
let sql: ReturnType<typeof postgres>;

const subscribersOf = async (requestId: string, on = sql) =>
  (
    await on<{ user_id: string; state: string }[]>`
      select user_id, state from request_subscriptions where org_id = ${ORG} and request_id = ${requestId} order by user_id`
  ).map((row) => `${row.user_id}:${row.state}`);

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await sql.end();
});

describe("the subscriber backfill", () => {
  it("subscribes the Requester, whoever picked it up, the Reviewers still in the workspace and every commenter still able to see it", async () => {
    // Not the Reviewer who left the workspace, not the commenter who is now a Viewer, not the bystander.
    expect(await subscribersOf(PLAIN)).toEqual([
      "subs_commenter:subscribed",
      "subs_creator:subscribed",
      "subs_picker:subscribed",
      "subs_reviewer:subscribed",
    ]);
  });

  it("subscribes the Requester after a handover, not the one before it", async () => {
    expect(await subscribersOf(HANDED_OVER)).toEqual(["subs_new_requester:subscribed"]);
  });

  it("leaves out a Reviewer who was taken off the Request", async () => {
    expect(await subscribersOf(REVIEWER_REMOVED)).toEqual(["subs_creator:subscribed", "subs_reviewer:subscribed"]);
  });
});

describe("the subscriber list", () => {
  it("holds one row per person per Request, subscribed or unsubscribed", async () => {
    await expect(
      sql`insert into request_subscriptions(org_id, request_id, user_id, state) values (${ORG}, ${PLAIN}, 'subs_creator', 'unsubscribed')`,
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      sql`insert into request_subscriptions(org_id, request_id, user_id, state) values (${ORG}, ${PLAIN}, 'subs_bystander', 'watching')`,
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("belongs to the Request's own workspace", async () => {
    await sql`insert into organizations(id,name,slug) values ('org_subscriptions_other','Other','subscriptions-other') on conflict do nothing`;
    await expect(
      sql`insert into request_subscriptions(org_id, request_id, user_id, state) values ('org_subscriptions_other', ${PLAIN}, 'subs_bystander', 'subscribed')`,
    ).rejects.toMatchObject({ code: "23503" });
    await sql`delete from organizations where id = 'org_subscriptions_other'`;
  });

  it("goes with its Request", async () => {
    expect(await subscribersOf(REVIEWER_REMOVED)).not.toEqual([]);
    await sql`delete from requests where id = ${REVIEWER_REMOVED}`;
    expect(await subscribersOf(REVIEWER_REMOVED)).toEqual([]);
  });

  it("is closed to every database role but the app's", async () => {
    expect(await sql`select relrowsecurity from pg_class where relname='request_subscriptions'`).toEqual([
      { relrowsecurity: true },
    ]);
    expect(
      await sql`select grantee from information_schema.role_table_grants where table_name='request_subscriptions' and grantee in ('PUBLIC','anon','authenticated')`,
    ).toEqual([]);
  });
});

describe("the subscriber backfill, before 0066 removed the Guest submissions", () => {
  let scratch: Scratch;
  beforeAll(async () => {
    scratch = await makeScratch({ stopBefore: "0066" });
  }, 120_000);
  afterAll(async () => scratch?.drop());

  it("subscribed a Guest to their own submission, and the Member who took it on", async () => {
    expect(await subscribersOf(GUEST_TAKEN_ON, scratch.sql)).toEqual([
      "subs_guest:subscribed",
      "subs_taker:subscribed",
    ]);
    expect(await subscribersOf(GUEST_WAITING, scratch.sql)).toEqual(["subs_guest:subscribed"]);
  });
});
