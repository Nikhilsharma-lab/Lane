// #662 (spec #660, story 36: safe to repeat): the delete script run once 0066 has dropped the Guest-only schema. It
// finds nothing and changes nothing, instead of stopping on a column that is gone.
import { describe, expect, it } from "vitest";
import { deleteGuests as runScript } from "./deletion.mts";
import { db, everything, guardsOn, guestsDatabase, scratchForEachTest } from "./test-guests";

scratchForEachTest({ after0066: true });

describe("a run after 0066", () => {
  it("says there is nothing to delete, on a dry run and with --delete, and asks nothing", async () => {
    const [{ column }] = await db()`select count(*)::int as column from information_schema.columns
      where table_schema = 'public' and table_name = 'requests' and column_name = 'guest_submission'`;
    expect(column).toBe(0);
    const before = await everything();

    for (const really of [false, true]) {
      const printed: string[] = [];
      const outcome = await runScript({
        environment: "staging",
        database: guestsDatabase(),
        storage: {
          description: "a made-up bucket",
          remove: async () => {
            throw new Error("No file should be removed");
          },
        },
        delete: really,
        ask: async () => {
          throw new Error("Nothing should be asked");
        },
        print: (line) => printed.push(line),
      });

      expect(outcome).toBe("done");
      expect(printed).toContain("Nothing to delete: no Guest, Guest invitation or Guest submission is left.");
    }
    expect(await everything()).toEqual(before);
  });

  it("still deletes a Guest membership and invitation left behind, and leaves both guards on", async () => {
    await db()`insert into organizations (id, name, slug) values ('org_after_0066', 'After 0066', 'after-0066')`;
    await db()`insert into profiles (id, full_name, email) values ('after_guest', 'Guest', 'after_guest@guests.test'),
      ('after_member', 'Member', 'after_member@guests.test')`;
    await db()`insert into member (id, organization_id, user_id, role, created_at) values
      ('after:guest', 'org_after_0066', 'after_guest', 'guest', now()),
      ('after:member', 'org_after_0066', 'after_member', 'member', now())`;
    await db()`insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
      values ('after_invite', 'org_after_0066', 'invitee@guests.test', 'guest', 'pending', '2027-01-01T00:00:00Z', now(), 'after_member')`;
    const guests = guestsDatabase();

    expect((await guests.counts()).map((found) => [found.orgId, found.guestMembers, found.guestInvitations])).toEqual([
      ["org_after_0066", 1, 1],
    ]);
    await guests.deleteRows();

    expect(await guests.counts()).toEqual([]);
    expect(await db()`select user_id from member where organization_id = 'org_after_0066'`).toEqual([
      { user_id: "after_member" },
    ]);
    expect(await guardsOn()).toHaveLength(2);
  });
});
