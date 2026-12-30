import { randomUUID } from "node:crypto";
import { withE2EDatabase } from "./helpers/database";
import { seedRoleRequest } from "./helpers/role-workspace";

/** Requests at each stage of the journey, for the bar's slot (#699, #718). Ada (the Admin) files; `worker` has it. */

const DAY_MS = 86_400_000;
export const utcDay = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
type Person = { id: string };

/** Picked up by `worker`, and Done if `done`. */
async function moveOn(id: string, worker: Person, done: boolean) {
  await withE2EDatabase(
    (sql) => sql`
      update requests set status = ${done ? "done" : "in_progress"}, assigned_to = ${worker.id},
        picked_up_at = ${new Date(Date.now() - 10 * DAY_MS)}, done_at = ${done ? new Date(Date.now() - DAY_MS) : null}
      where id = ${id}`,
  );
}

export const inProgress = async (orgId: string, author: Person, worker: Person, title: string) => {
  const id = await seedRoleRequest(orgId, author, title, { prd: true });
  await moveOn(id, worker, false);
  return id;
};

export const done = async (orgId: string, author: Person, worker: Person, title: string) => {
  const id = await seedRoleRequest(orgId, author, title, { prd: true });
  await moveOn(id, worker, true);
  return id;
};

/** Done with No measurable impact: the Requester closes it without a result (#153). */
export async function doneWithoutMeasure(orgId: string, author: Person, worker: Person, title: string) {
  const id = await withE2EDatabase(async (sql) => {
    const [row] = await sql<{ id: string }[]>`
      insert into requests ${sql({ org_id: orgId, title, description: "A copy change on the checkout button.", created_by: author.id, no_measurable_impact_reason: "A copy change" })}
      returning id`;
    return row.id;
  });
  await moveOn(id, worker, true);
  return id;
}

/** Open with its PRD, and the goal's current value still to fill in (#153). */
export async function unfinishedGoal(orgId: string, author: Person, title: string) {
  const id = await seedRoleRequest(orgId, author, title, { prd: true });
  await withE2EDatabase(
    (sql) =>
      sql`update requests set expected_impact = jsonb_set(expected_impact, '{primary,current}', 'null') where id = ${id}`,
  );
  return id;
}

/** Released 30 days ago by the Requester, with its result due `dueIn` days from today. */
export async function measuring(orgId: string, requesterId: string, title: string, dueIn: number) {
  const id = await seedRoleRequest(orgId, { id: requesterId }, title);
  const fact = {
    exposureDate: utcDay(-30),
    audience: "All shoppers",
    evidence: "Rollout log",
    dueDate: utcDay(dueIn),
    startDate: utcDay(-30),
    windowKind: "relative",
  };
  const event = {
    operationId: randomUUID(),
    fingerprint: "0".repeat(64),
    actorId: requesterId,
    at: new Date(Date.now() - 30 * DAY_MS).toISOString(),
    input: { kind: "release" },
    previousRelease: null,
    release: fact,
    previousOwnerId: requesterId,
    ownerId: requesterId,
    revision: 1,
  };
  const releaseState = { version: 1, ownerId: requesterId, release: fact, history: [event] };
  await withE2EDatabase(
    (sql) => sql`
      update requests set status = 'done', assigned_to = ${requesterId}, picked_up_at = ${new Date(Date.now() - 40 * DAY_MS)},
        done_at = ${new Date(Date.now() - 31 * DAY_MS)}, release_state = ${sql.json(releaseState)}
      where id = ${id}`,
  );
  return { id, dueDate: fact.dueDate };
}

/** Release history is immutable, so a released Request outlives its workspace's delete; a spec drops its own first,
 * with the rows that hang off them (the guard's switch turns their cascades off too). Local databases only. */
export const dropRequests = (orgId: string) =>
  withE2EDatabase((sql) =>
    sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const table of ["request_expected_impact_revisions", "request_agreements", "request_subscriptions"])
        await tx`delete from ${tx(table)} where org_id = ${orgId}`;
      await tx`delete from requests where org_id = ${orgId}`;
    }),
  );
