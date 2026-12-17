// #662 (spec #660, "The delete script"): the deletion SQL, run as the script runs it, on a scratch copy of lane_test
// owned by a role that isn't a superuser, as Supabase's postgres isn't. Each test arranges its own workspaces, runs
// the deletion and checks which rows are left, and that both guards on Requests are on again.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handToOwner, makeScratch, type Owner, type Scratch } from "../cutover/test-kit";
import { DELETION_SQL, postgresGuests } from "./clients.mts";

let scratch: Scratch;
let owner: Owner;
beforeEach(async () => {
  scratch = await makeScratch();
  owner = await handToOwner(scratch);
}, 60_000);
afterEach(async () => {
  await owner?.sql.end();
  await scratch?.drop();
});

const deleteGuests = () => postgresGuests(owner.sql).deleteRows();

const AT = "2026-11-24T00:00:00.000Z";
const fact = (actorId: string) => ({
  operationId: randomUUID(),
  fingerprint: "a".repeat(64),
  actorId,
  revision: 1,
});
const release = {
  exposureDate: "2026-10-01",
  audience: "All shoppers",
  evidence: "Rollout log",
  dueDate: "2026-11-10",
  startDate: "2026-10-01",
  windowKind: "relative",
};
const released = (ownerId: string) => ({
  version: 1,
  ownerId,
  release,
  history: [
    {
      ...fact(ownerId),
      at: AT,
      input: { kind: "release" },
      previousRelease: null,
      release,
      previousOwnerId: ownerId,
      ownerId,
    },
  ],
});
const closedWithoutResult = (ownerId: string) => ({
  ...fact(ownerId),
  version: 1,
  kind: "exception",
  reasonCode: "other",
  reason: "Never launched",
  ownerId,
  closedAt: AT,
  release: null,
});

/** A workspace with these people in it, by id and role. Each person gets a profile unless they have one. */
async function workspace(orgId: string, people: Record<string, string>) {
  const { sql } = scratch;
  await sql`insert into organizations (id, name, slug) values (${orgId}, ${`Workspace ${orgId}`}, ${orgId.replaceAll("_", "-")})`;
  for (const [userId, role] of Object.entries(people)) {
    await sql`insert into profiles (id, full_name, email) values (${userId}, ${userId}, ${`${userId}@guests.test`}) on conflict do nothing`;
    await sql`insert into member (id, organization_id, user_id, role, created_at) values (${`${orgId}:${userId}`}, ${orgId}, ${userId}, ${role}, now())`;
  }
}

type Filing = {
  guest?: boolean;
  takenOnBy?: string;
  state?: "open" | "in_progress" | "released" | "closed";
  followUpOf?: string;
  projectId?: string;
};

/** Files a Request as `userId`, with a comment, and moves it to `state`. Answers its id. */
async function file(orgId: string, userId: string, title: string, filing: Filing = {}) {
  const { sql } = scratch;
  const { guest = false, takenOnBy = null, state = "open", followUpOf = null, projectId = null } = filing;
  const status = state === "released" ? "done" : state === "closed" ? "in_progress" : state;
  const owner = takenOnBy ?? userId;
  const [{ id }] = await sql`
    insert into requests (org_id, title, description, created_by, status, guest_submission, taken_on_by, taken_on_at,
      follow_up_of, project_id, release_state, exception_closure, agreement_revision)
    values (${orgId}, ${title}, 'A problem', ${userId}, ${status}, ${guest}, ${takenOnBy}, ${takenOnBy ? AT : null},
      ${followUpOf}, ${projectId}, ${state === "released" ? sql.json(released(owner)) : null},
      ${state === "closed" ? sql.json(closedWithoutResult(owner)) : null}, ${state === "released" || state === "closed" ? 1 : 0})
    returning id`;
  await sql`insert into comments (request_id, author_id, body) values (${id}, ${userId}, ${`On ${title}`})`;
  return id as string;
}

const titles = async (orgId: string) =>
  (await scratch.sql`select title from requests where org_id = ${orgId} order by title`).map((row) => row.title);

const guardsOn = async () =>
  (
    await scratch.sql`select tgname from pg_trigger where tgrelid = 'public.requests'::regclass and tgenabled = 'O'
      and tgname in ('protect_request_release', 'protect_request_closure') order by tgname`
  ).map((row) => row.tgname);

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

/** Gives `userId` one of each personal row in the workspace: about `requestId` where a row names a Request. */
async function personalRows(orgId: string, userId: string, requestId: string) {
  const { sql } = scratch;
  await sql`insert into saved_views (org_id, owner_id, name, filters) values (${orgId}, ${userId}, 'Mine', ${sql.json({ status: "open" })})`;
  await sql`insert into delivery_preferences (org_id, user_id, channel) values (${orgId}, ${userId}, 'email')`;
  await sql`insert into first_run_progress (org_id, user_id, guide) values (${orgId}, ${userId}, 'joined')`;
  await sql`insert into request_subscriptions (org_id, request_id, user_id, state) values (${orgId}, ${requestId}, ${userId}, 'subscribed')
    on conflict do nothing`;
  await sql`insert into notifications (user_id, org_id, type, request_id, actor_id) values (${userId}, ${orgId}, 'comment_added', ${requestId}, ${userId})`;
}

/** Which personal rows `userId` has in the workspace, by table. */
async function personalRowsOf(orgId: string, userId: string) {
  const { sql } = scratch;
  const [counts] = await sql`select
    (select count(*)::int from saved_views where org_id = ${orgId} and owner_id = ${userId}) as saved_views,
    (select count(*)::int from delivery_preferences where org_id = ${orgId} and user_id = ${userId}) as delivery_preferences,
    (select count(*)::int from first_run_progress where org_id = ${orgId} and user_id = ${userId}) as first_run_progress,
    (select count(*)::int from request_subscriptions where org_id = ${orgId} and user_id = ${userId}) as request_subscriptions,
    (select count(*)::int from notifications where org_id = ${orgId} and user_id = ${userId}) as notifications`;
  return Object.keys(counts).filter((table) => counts[table] > 0);
}

const ALL_PERSONAL = [
  "saved_views",
  "delivery_preferences",
  "first_run_progress",
  "request_subscriptions",
  "notifications",
];

const rolesOf = async (userId: string) =>
  (await scratch.sql`select organization_id, role from member where user_id = ${userId} order by organization_id`).map(
    (row) => `${row.organization_id}: ${row.role}`,
  );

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
    expect(await scratch.sql`select id from profiles where id = 'both_person'`).toHaveLength(1);
  });

  it("deletes every Guest invitation, whatever its status, and keeps the others", async () => {
    const org = "org_guest_invitations";
    await workspace(org, { invites_admin: "admin" });
    const invite = (id: string, role: string, status: string, expiresAt = "2027-01-01T00:00:00Z") =>
      scratch.sql`insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
        values (${id}, ${org}, ${`${id}@guests.test`}, ${role}, ${status}, ${expiresAt}, now(), 'invites_admin')`;
    for (const status of ["pending", "accepted", "rejected", "canceled"])
      await invite(`guest_${status}`, "guest", status);
    await invite("guest_expired", "guest", "pending", "2026-01-01T00:00:00Z");
    await invite("viewer_pending", "viewer", "pending");
    await invite("member_accepted", "member", "accepted");

    await deleteGuests();

    const left = await scratch.sql`select id from invitation where organization_id = ${org} order by id`;
    expect(left.map((row) => row.id)).toEqual(["member_accepted", "viewer_pending"]);
  });
});

describe("what stays", () => {
  it("keeps a Viewer's membership and personal rows, a Guest's Project with a Member's Request in it, and the Free Request count", async () => {
    const org = "org_guest_keeps";
    await workspace(org, { keeps_guest: "guest", keeps_viewer: "viewer", keeps_member: "member" });
    const [{ id: project }] =
      await scratch.sql`insert into projects (org_id, name, created_by) values (${org}, 'Guest-made', 'keeps_guest') returning id`;
    const memberRequest = await file(org, "keeps_member", "Member's Request in it", { projectId: project });
    await file(org, "keeps_guest", "Guest's in it", { guest: true, takenOnBy: "keeps_member", projectId: project });
    await personalRows(org, "keeps_viewer", memberRequest);
    const billing = async () =>
      await scratch.sql`select free_requests_used, plan_state from workspace_billing where org_id = ${org}`;
    const billedBefore = await billing();
    expect(billedBefore).toEqual([{ free_requests_used: 1, plan_state: "free" }]);

    await deleteGuests();

    expect(await rolesOf("keeps_viewer")).toEqual([`${org}: viewer`]);
    expect(await personalRowsOf(org, "keeps_viewer")).toEqual(ALL_PERSONAL);
    expect(await scratch.sql`select name from projects where id = ${project}`).toEqual([{ name: "Guest-made" }]);
    expect(await titles(org)).toEqual(["Member's Request in it"]);
    expect(await billing()).toEqual(billedBefore);
    expect(
      (await scratch.sql`select id from profiles where id in ('keeps_guest', 'keeps_viewer') order by id`).map(
        (row) => row.id,
      ),
    ).toEqual(["keeps_guest", "keeps_viewer"]);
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
    await scratch.sql`insert into request_attachments (id, org_id, request_id, uploaded_by, storage_path, file_name, mime_type, size_bytes, uploaded_at)
      values (${prd}, ${org}, ${submission}, 'cascade_guest', ${`${org}/${submission}/${prd}`}, 'brief.pdf', 'application/pdf', 10, now())`;
    await scratch.sql`alter table requests disable trigger lock_request_prd`;
    await scratch.sql`update requests set prd_attachment_id = ${prd} where id = ${submission}`;
    await scratch.sql`alter table requests enable trigger lock_request_prd`;
    await scratch.sql`insert into request_agreements (request_id, org_id) values (${submission}, ${org})`;
    await scratch.sql`insert into request_agreement_events (org_id, request_id, revision, operation_id, actor_id, kind, payload)
      values (${org}, ${submission}, 1, ${randomUUID()}, 'cascade_member', 'reviewer_removed',
        ${scratch.sql.json({ version: 1, fingerprint: "a".repeat(64), input: {}, result: { success: true, revision: 1 } })})`;
    const group = randomUUID();
    await scratch.sql`insert into same_problem_members (org_id, request_id, group_id, added_by)
      values (${org}, ${submission}, ${group}, 'cascade_member'), (${org}, ${memberRequest}, ${group}, 'cascade_member')`;
    await scratch.sql`insert into same_problem_events (org_id, request_id, kind, other_request_id, other_request_number, actor_id)
      values (${org}, ${submission}, 'linked', ${memberRequest}, 2, 'cascade_member')`;

    await deleteGuests();

    expect(await titles(org)).toEqual(["Member's Request"]);
    expect(await scratch.sql`select id from request_attachments where org_id = ${org}`).toEqual([]);
    expect(await scratch.sql`select request_id from request_agreement_events where org_id = ${org}`).toEqual([]);
    expect(await scratch.sql`select request_id from same_problem_members where org_id = ${org}`).toEqual([]);
    expect(await scratch.sql`select id from comments where request_id = ${submission}`).toEqual([]);
  });
});

/** Every row in every public table, by table, to show a run changed nothing. */
async function everything() {
  const tables = await scratch.sql`select tablename from pg_tables where schemaname = 'public' order by tablename`;
  const rows: Record<string, string[]> = {};
  for (const { tablename } of tables)
    rows[tablename] = (await scratch.sql`select to_jsonb(t)::text as row from ${scratch.sql(tablename)} t`)
      .map((found) => found.row)
      .sort();
  return rows;
}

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
    await scratch.sql.unsafe(`
      create function public.refuse_for_test() returns trigger language plpgsql as $$
      begin raise exception 'Refused for the test'; end $$;
      create trigger refuse_for_test before delete on public.invitation for each row execute function public.refuse_for_test();`);
    await scratch.sql`insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id)
      values ('failure_invite', ${org}, 'invitee@guests.test', 'guest', 'pending', '2027-01-01T00:00:00Z', now(), 'failure_member')`;
    const before = await everything();

    await expect(deleteGuests()).rejects.toThrow("Refused for the test");

    expect(await everything()).toEqual(before);
    expect(await guardsOn()).toHaveLength(2);
  });
});

describe("as a test fixture", () => {
  it("runs under psql, as the test setup loads a fixture, and leaves no Guest row anywhere in the database", async () => {
    // lane_test's own fixtures already hold Guests and Guest submissions (request-subscriptions-fixtures.sql, say).
    const org = "org_guest_fixture";
    await workspace(org, { fixture_guest: "guest", fixture_member: "member" });
    await file(org, "fixture_guest", "Guest submission", { guest: true, takenOnBy: "fixture_member", state: "closed" });

    execFileSync("psql", [owner.url, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", DELETION_SQL], {
      env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
      stdio: "pipe",
    });

    const [left] = await scratch.sql`select
      (select count(*)::int from requests where guest_submission) as guest_submissions,
      (select count(*)::int from member where role = 'guest') as guest_members,
      (select count(*)::int from invitation where role = 'guest') as guest_invitations`;
    expect(left).toEqual({ guest_submissions: 0, guest_members: 0, guest_invitations: 0 });
    expect(await guardsOn()).toHaveLength(2);
  });
});
