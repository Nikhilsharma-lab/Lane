// #662 (spec #660, "The delete script"): the counts the dry run prints and the files a run removes, read on a scratch
// database before 0066 (test-guests.ts), with the same choice of Requests as the deletion SQL.
import { describe, expect, it } from "vitest";
import {
  attach,
  db,
  everything,
  file,
  guestsDatabase,
  personalRows,
  scratchForEachTest,
  workspace,
} from "./test-guests";

scratchForEachTest();

describe("what a run would delete", () => {
  it("counts, per workspace, the Guests, their invitations, submissions by state, Follow-ups, files and personal rows, and deletes nothing", async () => {
    const org = "org_guest_counts";
    await workspace(org, { counts_guest: "guest", counts_other_guest: "guest", counts_member: "member" });
    await db()`insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id) values
      ('counts_pending', ${org}, 'a@guests.test', 'guest', 'pending', '2027-01-01T00:00:00Z', now(), 'counts_member'),
      ('counts_canceled', ${org}, 'b@guests.test', 'guest', 'canceled', '2027-01-01T00:00:00Z', now(), 'counts_member'),
      ('counts_viewer', ${org}, 'c@guests.test', 'viewer', 'pending', '2027-01-01T00:00:00Z', now(), 'counts_member')`;
    const waiting = await file(org, "counts_guest", "Waiting", { guest: true });
    await file(org, "counts_guest", "Taken on", { guest: true, takenOnBy: "counts_member" });
    const releasedOne = await file(org, "counts_guest", "Released", {
      guest: true,
      takenOnBy: "counts_member",
      state: "released",
    });
    await file(org, "counts_other_guest", "Closed", { guest: true, takenOnBy: "counts_member", state: "closed" });
    const first = await file(org, "counts_member", "First Follow-up", { followUpOf: releasedOne, state: "released" });
    const second = await file(org, "counts_member", "Second Follow-up", { followUpOf: first });
    const memberRequest = await file(org, "counts_member", "Member's own");
    const paths = [
      await attach(org, waiting, "counts_guest"),
      await attach(org, releasedOne, "counts_guest"),
      await attach(org, second, "counts_member"),
    ];
    await attach(org, memberRequest, "counts_member");
    await personalRows(org, "counts_guest", memberRequest);
    const before = await everything();

    const guests = guestsDatabase();
    const counts = (await guests.counts()).filter((workspace) => workspace.orgId === org);
    const toRemove = (await guests.attachmentPaths()).filter((path) => path.startsWith(`${org}/`));

    expect(counts).toEqual([
      {
        orgId: org,
        name: `Workspace ${org}`,
        guestMembers: 2,
        guestInvitations: 2,
        waiting: 1,
        takenOn: 1,
        released: 1,
        closed: 1,
        followUps: 2,
        attachmentFiles: 3,
        savedViews: 1,
        notificationSettings: 1,
        firstRunProgress: 1,
        // Filing subscribes the filer: counts_guest filed three, counts_other_guest one, and personalRows adds one.
        subscriptions: 5,
        notifications: 1,
      },
    ]);
    expect(toRemove.sort()).toEqual(paths.sort());
    expect(await everything()).toEqual(before);
  });

  it("finds nothing once the deletion has run", async () => {
    await workspace("org_guest_counted_once", { counted_guest: "guest" });
    await file("org_guest_counted_once", "counted_guest", "Waiting", { guest: true });
    const guests = guestsDatabase();
    await guests.deleteRows();

    expect(await guests.counts()).toEqual([]);
    expect(await guests.attachmentPaths()).toEqual([]);
  });
});
