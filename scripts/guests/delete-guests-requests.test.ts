// #662 (spec #660, "The delete script"): which Requests the deletion SQL takes, run as the script runs it on a scratch
// database before 0066 (test-guests.ts). Each test arranges its own workspace, runs it and checks which rows are left.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db, deleteGuests, file, guardsOn, scratchForEachTest, titles, workspace } from "./test-guests";

scratchForEachTest();

describe("Guest submissions", () => {
  it("deletes one in each state, waiting, taken on, released and Closed, and keeps a Member's Request", async () => {
    const org = "org_guest_states";
    await workspace(org, { states_guest: "guest", states_member: "member" });
    await file(org, "states_guest", "Waiting", { guest: true });
    await file(org, "states_guest", "Taken on", { guest: true, takenOnBy: "states_member" });
    await file(org, "states_guest", "Released", { guest: true, takenOnBy: "states_member", state: "released" });
    await file(org, "states_guest", "Closed", { guest: true, takenOnBy: "states_member", state: "closed" });
    await file(org, "states_member", "Member's own", { state: "released" });

    await deleteGuests();

    expect(await titles(org)).toEqual(["Member's own"]);
    expect(await guardsOn()).toEqual(["protect_request_closure", "protect_request_release"]);
  });

  it("deletes a chain of two Follow-ups of one, and keeps a Follow-up of a Member's Request", async () => {
    const org = "org_guest_chain";
    await workspace(org, { chain_guest: "guest", chain_member: "member" });
    const submission = await file(org, "chain_guest", "Guest submission", {
      guest: true,
      takenOnBy: "chain_member",
      state: "released",
    });
    const first = await file(org, "chain_member", "First Follow-up", { followUpOf: submission, state: "released" });
    await file(org, "chain_member", "Second Follow-up", { followUpOf: first });
    const own = await file(org, "chain_member", "Member's own", { state: "released" });
    await file(org, "chain_member", "Follow-up of the Member's own", { followUpOf: own });

    await deleteGuests();

    expect(await titles(org)).toEqual(["Follow-up of the Member's own", "Member's own"]);
    expect(await guardsOn()).toHaveLength(2);
  });
});

describe("the rows that go with a Guest submission", () => {
  it("go by cascade: its attachment rows, PRD file, review history and Same problem link, and the Member's linked Request stays", async () => {
    const org = "org_guest_cascades";
    await workspace(org, { cascade_guest: "guest", cascade_member: "member" });
    const submission = await file(org, "cascade_guest", "Guest submission", {
      guest: true,
      takenOnBy: "cascade_member",
      state: "released",
    });
    const memberRequest = await file(org, "cascade_member", "Member's Request");
    const prd = randomUUID();
    await db()`insert into request_attachments (id, org_id, request_id, uploaded_by, storage_path, file_name, mime_type, size_bytes, uploaded_at)
      values (${prd}, ${org}, ${submission}, 'cascade_guest', ${`${org}/${submission}/${prd}`}, 'brief.pdf', 'application/pdf', 10, now())`;
    await db()`alter table requests disable trigger lock_request_prd`;
    await db()`update requests set prd_attachment_id = ${prd} where id = ${submission}`;
    await db()`alter table requests enable trigger lock_request_prd`;
    await db()`insert into request_agreements (request_id, org_id) values (${submission}, ${org})`;
    await db()`insert into request_agreement_events (org_id, request_id, revision, operation_id, actor_id, kind, payload)
      values (${org}, ${submission}, 1, ${randomUUID()}, 'cascade_member', 'reviewer_removed',
        ${db().json({ version: 1, fingerprint: "a".repeat(64), input: {}, result: { success: true, revision: 1 } })})`;
    const group = randomUUID();
    await db()`insert into same_problem_members (org_id, request_id, group_id, added_by)
      values (${org}, ${submission}, ${group}, 'cascade_member'), (${org}, ${memberRequest}, ${group}, 'cascade_member')`;
    await db()`insert into same_problem_events (org_id, request_id, kind, other_request_id, other_request_number, actor_id)
      values (${org}, ${submission}, 'linked', ${memberRequest}, 2, 'cascade_member')`;

    await deleteGuests();

    expect(await titles(org)).toEqual(["Member's Request"]);
    expect(await db()`select id from request_attachments where org_id = ${org}`).toEqual([]);
    expect(await db()`select request_id from request_agreement_events where org_id = ${org}`).toEqual([]);
    expect(await db()`select request_id from same_problem_members where org_id = ${org}`).toEqual([]);
    expect(await db()`select id from comments where request_id = ${submission}`).toEqual([]);
  });
});
