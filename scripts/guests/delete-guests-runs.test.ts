// #662 (spec #660, "The delete script"): the deletion SQL run twice, failing part way, and loaded with psql as the test
// setup loads a fixture, each on a scratch database before 0066 (test-guests.ts).
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { DELETION_SQL } from "./clients.mts";
import {
  db,
  deleteGuests,
  everything,
  file,
  guardsOn,
  ownerUrl,
  personalRows,
  scratchForEachTest,
  workspace,
} from "./test-guests";

scratchForEachTest();

describe("running it again", () => {
  it("finds nothing and changes nothing", async () => {
    const org = "org_guest_twice";
    await workspace(org, { twice_guest: "guest", twice_member: "member" });
    const submission = await file(org, "twice_guest", "Guest submission", {
      guest: true,
      takenOnBy: "twice_member",
      state: "released",
    });
    await file(org, "twice_member", "Follow-up", { followUpOf: submission });
    await personalRows(org, "twice_guest", submission);
    await deleteGuests();
    const once = await everything();

    await deleteGuests();

    expect(await everything()).toEqual(once);
    expect(await guardsOn()).toHaveLength(2);
  });
});

describe("a failure part way", () => {
  it("deletes nothing and leaves both guards on", async () => {
    const org = "org_guest_failure";
    await workspace(org, { failure_guest: "guest", failure_member: "member" });
    await file(org, "failure_guest", "Guest submission", { guest: true, takenOnBy: "failure_member", state: "closed" });
    // Something refuses the last deletion, the invitations, after every other deletion has run.
    await db().unsafe(`
      create function public.refuse_for_test() returns trigger language plpgsql as $$
      begin raise exception 'Refused for the test'; end $$;
      create trigger refuse_for_test before delete on public.invitation for each row execute function public.refuse_for_test();`);
    await db()`insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
      values ('failure_invite', ${org}, 'invitee@guests.test', 'guest', 'pending', '2027-01-01T00:00:00Z', now(), 'failure_member')`;
    const before = await everything();

    await expect(deleteGuests()).rejects.toThrow("Refused for the test");

    expect(await everything()).toEqual(before);
    expect(await guardsOn()).toHaveLength(2);
  });
});

describe("as a test fixture", () => {
  it("runs under psql, as the test setup loads a fixture, and leaves no Guest row anywhere in the database", async () => {
    // The fixtures before 0066 already hold Guests and Guest submissions (request-subscriptions-fixtures.sql, say).
    const org = "org_guest_fixture";
    await workspace(org, { fixture_guest: "guest", fixture_member: "member" });
    await file(org, "fixture_guest", "Guest submission", { guest: true, takenOnBy: "fixture_member", state: "closed" });

    execFileSync("psql", [ownerUrl(), "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", DELETION_SQL], {
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      stdio: "pipe",
    });

    const [left] = await db()`select
      (select count(*)::int from requests where guest_submission) as guest_submissions,
      (select count(*)::int from member where role = 'guest') as guest_members,
      (select count(*)::int from invitation where role = 'guest') as guest_invitations`;
    expect(left).toEqual({ guest_submissions: 0, guest_members: 0, guest_invitations: 0 });
    expect(await guardsOn()).toHaveLength(2);
  });
});
