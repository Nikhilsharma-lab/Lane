import postgres from "postgres";
import { requireTestDatabase } from "@/test/test-database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Migration 0062 (#621): each Request's subscriber list, one row per person per Request per workspace, subscribed or
 * unsubscribed. It backfills existing Requests once (src/test/request-subscriptions-fixtures.sql) with the Requester
 * after any handover, the Guest submitter, whoever picked it up, the member Reviewers and every past commenter, each
 * only while they can still see the Request and never a Viewer.
 */
const ORG = "org_subscriptions_backfill";
const PLAIN = "00000000-0000-4000-8000-000000000621";
const HANDED_OVER = "00000000-0000-4000-8000-000000000622";
const GUEST_TAKEN_ON = "00000000-0000-4000-8000-000000000623";
const GUEST_WAITING = "00000000-0000-4000-8000-000000000624";
const REVIEWER_REMOVED = "00000000-0000-4000-8000-000000000625";
let sql: ReturnType<typeof postgres>;

const subscribersOf = async (requestId: string) =>
  (
    await sql<{ user_id: string; state: string }[]>`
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

  it("subscribes a Guest to their own submission, and the Member who took it on", async () => {
    expect(await subscribersOf(GUEST_TAKEN_ON)).toEqual(["subs_guest:subscribed", "subs_taker:subscribed"]);
    expect(await subscribersOf(GUEST_WAITING)).toEqual(["subs_guest:subscribed"]);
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
    await sql`delete from requests where id = ${GUEST_WAITING}`;
    expect(await subscribersOf(GUEST_WAITING)).toEqual([]);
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
