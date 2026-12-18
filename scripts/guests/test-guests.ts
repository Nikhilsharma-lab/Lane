// #662 (spec #660): what the Guest deletion's SQL tests share. Each test gets its own scratch database built as
// lane_test is, stopped before 0066 (#668), which drops the Guest-only schema; owned by a role that isn't a superuser,
// as Supabase's postgres isn't; and builders for the rows a Guest leaves behind.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach } from "vitest";
import { handToOwner, makeScratch, type Owner, type Scratch } from "../cutover/test-kit";
import { postgresGuests } from "./clients.mts";

let held: { scratch: Scratch; owner: Owner } | undefined;

/**
 * A fresh scratch database for each test in the file, dropped after it: as an environment stands before 0066, or with
 * `after0066` as it stands once every migration has run.
 */
export function scratchForEachTest({ after0066 = false } = {}) {
  beforeEach(async () => {
    const scratch = await makeScratch(after0066 ? {} : { stopBefore: "0066" });
    held = { scratch, owner: await handToOwner(scratch) };
  }, 60_000);
  afterEach(async () => {
    await held?.owner.sql.end();
    await held?.scratch.drop();
    held = undefined;
  });
}

function current() {
  if (!held) throw new Error("Call scratchForEachTest() in the test file first.");
  return held;
}

/** A superuser client on the scratch database, for arranging rows and reading what is left. */
export const db = () => current().scratch.sql;
/** The scratch database's connection string as its owner, as the script connects. */
export const ownerUrl = () => current().owner.url;
/** The Guest deletion's database end, connected as the owner. */
export const guestsDatabase = () => postgresGuests(current().owner.sql, "a scratch database");
export const deleteGuests = () => guestsDatabase().deleteRows();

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
export async function workspace(orgId: string, people: Record<string, string>) {
  const sql = db();
  await sql`insert into organizations (id, name, slug) values (${orgId}, ${`Workspace ${orgId}`}, ${orgId.replaceAll("_", "-")})`;
  for (const [userId, role] of Object.entries(people)) {
    await sql`insert into profiles (id, full_name, email) values (${userId}, ${userId}, ${`${userId}@guests.test`}) on conflict do nothing`;
    await sql`insert into member (id, organization_id, user_id, role, created_at) values (${`${orgId}:${userId}`}, ${orgId}, ${userId}, ${role}, now())`;
  }
}

export type Filing = {
  guest?: boolean;
  takenOnBy?: string;
  state?: "open" | "in_progress" | "released" | "closed";
  followUpOf?: string;
  projectId?: string;
};

/** Files a Request as `userId`, with a comment, and moves it to `state`. Answers its id. */
export async function file(orgId: string, userId: string, title: string, filing: Filing = {}) {
  const sql = db();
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

export const titles = async (orgId: string) =>
  (await db()`select title from requests where org_id = ${orgId} order by title`).map((row) => row.title);

export const guardsOn = async () =>
  (
    await db()`select tgname from pg_trigger where tgrelid = 'public.requests'::regclass and tgenabled = 'O'
      and tgname in ('protect_request_release', 'protect_request_closure') order by tgname`
  ).map((row) => row.tgname);

/** Gives `userId` one of each personal row in the workspace: about `requestId` where a row names a Request. */
export async function personalRows(orgId: string, userId: string, requestId: string) {
  const sql = db();
  await sql`insert into saved_views (org_id, owner_id, name, filters) values (${orgId}, ${userId}, 'Mine', ${sql.json({ status: "open" })})`;
  await sql`insert into delivery_preferences (org_id, user_id, channel) values (${orgId}, ${userId}, 'email')`;
  await sql`insert into first_run_progress (org_id, user_id, guide) values (${orgId}, ${userId}, 'joined')`;
  await sql`insert into request_subscriptions (org_id, request_id, user_id, state) values (${orgId}, ${requestId}, ${userId}, 'subscribed')
    on conflict do nothing`;
  await sql`insert into notifications (user_id, org_id, type, request_id, actor_id) values (${userId}, ${orgId}, 'comment_added', ${requestId}, ${userId})`;
}

/** Which personal rows `userId` has in the workspace, by table. */
export async function personalRowsOf(orgId: string, userId: string) {
  const sql = db();
  const [counts] = await sql`select
    (select count(*)::int from saved_views where org_id = ${orgId} and owner_id = ${userId}) as saved_views,
    (select count(*)::int from delivery_preferences where org_id = ${orgId} and user_id = ${userId}) as delivery_preferences,
    (select count(*)::int from first_run_progress where org_id = ${orgId} and user_id = ${userId}) as first_run_progress,
    (select count(*)::int from request_subscriptions where org_id = ${orgId} and user_id = ${userId}) as request_subscriptions,
    (select count(*)::int from notifications where org_id = ${orgId} and user_id = ${userId}) as notifications`;
  return Object.keys(counts).filter((table) => counts[table] > 0);
}

export const ALL_PERSONAL = [
  "saved_views",
  "delivery_preferences",
  "first_run_progress",
  "request_subscriptions",
  "notifications",
];

export const rolesOf = async (userId: string) =>
  (await db()`select organization_id, role from member where user_id = ${userId} order by organization_id`).map(
    (row) => `${row.organization_id}: ${row.role}`,
  );

/** Every row in every public table, by table, to show a run changed nothing. */
export async function everything() {
  const tables = await db()`select tablename from pg_tables where schemaname = 'public' order by tablename`;
  const rows: Record<string, string[]> = {};
  for (const { tablename } of tables)
    rows[tablename] = (await db()`select to_jsonb(t)::text as row from ${db()(tablename)} t`)
      .map((found) => found.row)
      .sort();
  return rows;
}

/** Adds an attachment row to the Request, as an upload leaves it, and answers its stored path. */
export async function attach(orgId: string, requestId: string, userId: string) {
  const id = randomUUID();
  const storagePath = `${orgId}/${requestId}/${id}`;
  await db()`insert into request_attachments (id, org_id, request_id, uploaded_by, storage_path, file_name, mime_type, size_bytes, uploaded_at)
    values (${id}, ${orgId}, ${requestId}, ${userId}, ${storagePath}, 'brief.pdf', 'application/pdf', 10, now())`;
  return storagePath;
}
