// #662 (spec #660, "The delete script"): whose memberships, invitations and personal rows the deletion SQL takes, and
// what it keeps, run as the script runs it on a scratch database before 0066 (test-guests.ts).
import { describe, expect, it } from "vitest";
import {
  ALL_PERSONAL,
  db,
  deleteGuests,
  file,
  personalRows,
  personalRowsOf,
  rolesOf,
  scratchForEachTest,
  titles,
  workspace,
} from "./test-guests";

scratchForEachTest();

describe("Guests", () => {
  it("removes a Guest's membership and their personal rows in that workspace, and keeps them as a Member elsewhere", async () => {
    const [guesting, membering] = ["org_guest_here", "org_member_there"];
    await workspace(guesting, { both_person: "guest", here_member: "member" });
    await workspace(membering, { both_person: "member" });
    const here = await file(guesting, "here_member", "Member's Request here");
    const there = await file(membering, "both_person", "Their own Request there");
    await personalRows(guesting, "both_person", here);
    await personalRows(guesting, "here_member", here);
    await personalRows(membering, "both_person", there);

    await deleteGuests();

    expect(await rolesOf("both_person")).toEqual([`${membering}: member`]);
    expect(await personalRowsOf(guesting, "both_person")).toEqual([]);
    expect(await personalRowsOf(guesting, "here_member")).toEqual(ALL_PERSONAL);
    expect(await personalRowsOf(membering, "both_person")).toEqual(ALL_PERSONAL);
    expect(await titles(guesting)).toEqual(["Member's Request here"]);
    expect(await titles(membering)).toEqual(["Their own Request there"]);
    expect(await db()`select id from profiles where id = 'both_person'`).toHaveLength(1);
  });

  it("deletes every Guest invitation, whatever its status, and keeps the others", async () => {
    const org = "org_guest_invitations";
    await workspace(org, { invites_admin: "admin" });
    const invite = (id: string, role: string, status: string, expiresAt = "2027-01-01T00:00:00Z") =>
      db()`insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
        values (${id}, ${org}, ${`${id}@guests.test`}, ${role}, ${status}, ${expiresAt}, now(), 'invites_admin')`;
    for (const status of ["pending", "accepted", "rejected", "canceled"])
      await invite(`guest_${status}`, "guest", status);
    await invite("guest_expired", "guest", "pending", "2026-01-01T00:00:00Z");
    await invite("viewer_pending", "viewer", "pending");
    await invite("member_accepted", "member", "accepted");

    await deleteGuests();

    const left = await db()`select id from invitation where organization_id = ${org} order by id`;
    expect(left.map((row) => row.id)).toEqual(["member_accepted", "viewer_pending"]);
  });
});

describe("what stays", () => {
  it("keeps a Viewer's membership and personal rows, a Guest's Project with a Member's Request in it, and the Free Request count", async () => {
    const org = "org_guest_keeps";
    await workspace(org, { keeps_guest: "guest", keeps_viewer: "viewer", keeps_member: "member" });
    const [{ id: project }] =
      await db()`insert into projects (org_id, name, created_by) values (${org}, 'Guest-made', 'keeps_guest') returning id`;
    const memberRequest = await file(org, "keeps_member", "Member's Request in it", { projectId: project });
    await file(org, "keeps_guest", "Guest's in it", { guest: true, takenOnBy: "keeps_member", projectId: project });
    await personalRows(org, "keeps_viewer", memberRequest);
    const billing = async () =>
      await db()`select free_requests_used, plan_state from workspace_billing where org_id = ${org}`;
    const billedBefore = await billing();
    expect(billedBefore).toEqual([{ free_requests_used: 1, plan_state: "free" }]);

    await deleteGuests();

    expect(await rolesOf("keeps_viewer")).toEqual([`${org}: viewer`]);
    expect(await personalRowsOf(org, "keeps_viewer")).toEqual(ALL_PERSONAL);
    expect(await db()`select name from projects where id = ${project}`).toEqual([{ name: "Guest-made" }]);
    expect(await titles(org)).toEqual(["Member's Request in it"]);
    expect(await billing()).toEqual(billedBefore);
    expect(
      (await db()`select id from profiles where id in ('keeps_guest', 'keeps_viewer') order by id`).map(
        (row) => row.id,
      ),
    ).toEqual(["keeps_guest", "keeps_viewer"]);
  });
});
