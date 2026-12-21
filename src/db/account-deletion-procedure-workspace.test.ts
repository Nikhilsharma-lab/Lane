/**
 * #404 (spec #383, #345 Q7): `docs/operations/account-deletion/`, run as written. Each SQL block in the document
 * starts with `-- step: <name>`; the tests run those blocks, with the operator's variables filled in, on the local
 * lane_test database, against people and workspaces made through the real auth route.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  AuthBrowser,
  authRouteTestFile,
  doorData,
  doorInvite,
  fakeOutbound,
  signIn,
  switchOnAuthRoute,
  type Outbound,
} from "@/test/auth-route-browser";
import { PROCEDURE } from "./account-deletion-procedure-fixtures";

const DOMAIN = "account-deletion-workspace.test";
const { connection: sql, signedIn, createWorkspace, join } = authRouteTestFile(DOMAIN);

let outbound: Outbound;
beforeEach(() => {
  switchOnAuthRoute();
  outbound = fakeOutbound();
});

// Deleted people no longer have an address at DOMAIN, so the shared clean-up can't find them.
afterAll(async () => {
  await sql`delete from organizations where slug like ${`${DOMAIN.replace(/[^a-z0-9]+/g, "-")}-%`}`;
  await sql`delete from profiles where email like 'former-member-%@deleted.invalid'`;
});

/** Runs one of the document's SQL blocks, stopping at the first error as `ON_ERROR_STOP` does. Answers each statement's rows. */
async function run(step: string, variables: Record<string, string>): Promise<Record<string, unknown>[][]> {
  const block = [...PROCEDURE.matchAll(/```sql\n([\s\S]*?)```/g)]
    .map((match) => match[1])
    .find((text) => text.startsWith(`-- step: ${step}\n`));
  if (!block) throw new Error(`The procedure has no step called ${step}`);
  const text = block.replace(/:'(\w+)'/g, (_, name: string) => {
    if (!(name in variables)) throw new Error(`The step ${step} needs ${name}`);
    return `'${variables[name].replaceAll("'", "''")}'`;
  });
  try {
    const results = await sql.unsafe(text);
    return (Array.isArray(results[0]) ? (results as unknown as Record<string, unknown>[][]) : [results]).map((rows) => [
      ...rows,
    ]);
  } catch (error) {
    await sql.unsafe("rollback");
    throw error;
  }
}

async function fileRequest(orgId: string, userId: string, title: string) {
  const [{ id }] =
    await sql`insert into requests (org_id, title, description, created_by) values (${orgId}, ${title}, 'A problem', ${userId}) returning id`;
  await sql`insert into comments (request_id, author_id, body) values (${id}, ${userId}, ${`Comment on ${title}`})`;
  return id as string;
}

describe("deleting a workspace", () => {
  // Released and Closed Requests hold their workspace, so the shared clean-up can't delete it.
  const filled: string[] = [];
  afterAll(async () => {
    for (const orgId of filled) await run("delete-workspace", { org_id: orgId });
  });

  /** A workspace with a row in every table that holds workspace rows, a released Request and a Closed one included. */
  async function filledWorkspace(label: string) {
    const admin = await signedIn(outbound, label);
    const orgId = await createWorkspace(admin.browser);
    filled.push(orgId);
    const userId = admin.userId;
    const { userId: memberId } = await join(outbound, admin.browser, "member", `${label}-member`);
    doorData(await doorInvite(admin.browser, { email: `pending-${label}@${DOMAIN}`, role: "viewer" }));
    const open = await fileRequest(orgId, userId, `${label} open`);
    const released = await fileRequest(orgId, memberId, `${label} released`);
    const closed = await fileRequest(orgId, userId, `${label} closed`);

    const at = "2026-11-24T00:00:00.000Z";
    const fact = { operationId: randomUUID(), fingerprint: "a".repeat(64), actorId: userId, revision: 1 };
    const releaseState = {
      version: 1,
      ownerId: userId,
      release: null,
      history: [
        {
          ...fact,
          at,
          input: { kind: "transfer" },
          previousRelease: null,
          release: null,
          previousOwnerId: userId,
          ownerId: userId,
        },
      ],
    };
    await sql`update requests set status = 'done', release_state = ${sql.json(releaseState)}, agreement_revision = 1 where id = ${released}`;
    await sql`update requests set status = 'in_progress' where id = ${closed}`;
    await sql`update requests set exception_closure = ${sql.json({ ...fact, version: 1, kind: "exception", reasonCode: "other", reason: "Never launched", ownerId: userId, closedAt: at, release: null })}, agreement_revision = 1 where id = ${closed}`;
    await sql`insert into requests (org_id, title, description, created_by, follow_up_of) values (${orgId}, ${`${label} follow-up`}, 'More', ${userId}, ${closed})`;

    await sql`insert into projects (org_id, name, created_by) values (${orgId}, ${label}, ${userId})`;
    await sql`insert into workspace_labels (org_id, name, colour, created_by) values (${orgId}, ${label}, 'blue', ${userId})`;
    await sql`insert into notifications (user_id, org_id, type, request_id, actor_id) values (${memberId}, ${orgId}, 'comment_added', ${open}, ${userId})`;
    await sql`insert into request_attachments (id, org_id, request_id, uploaded_by, storage_path, file_name, mime_type, size_bytes) values (${randomUUID()}, ${orgId}, ${open}, ${userId}, ${`${orgId}/${open}/${randomUUID()}`}, 'brief.pdf', 'application/pdf', 10)`;
    await sql`insert into request_agreements (request_id, org_id) values (${open}, ${orgId})`;
    await sql`insert into request_agreement_events (org_id, request_id, revision, operation_id, actor_id, kind, payload) values (${orgId}, ${open}, 1, ${randomUUID()}, ${userId}, 'reviewer_removed', ${sql.json({ version: 1, fingerprint: "a".repeat(64), input: {}, result: { success: true, revision: 1 } })})`;
    await sql`insert into request_expected_impact_revisions (org_id, request_id, revision, no_measurable_impact_reason, author_id, recorded_as) values (${orgId}, ${open}, 2, 'Nothing to measure', ${userId}, 'revised')`;
    const [{ id: definition }] =
      await sql`insert into metric_definitions (org_id, name, unit, created_by) values (${orgId}, 'Signups', 'count', ${userId}) returning id`;
    await sql`insert into metric_definition_history (org_id, definition_id, revision, kind, after, author_id) values (${orgId}, ${definition}, 1, 'created', ${sql.json({ name: "Signups" })}, ${userId})`;
    await sql`insert into metric_definition_aliases (org_id, definition_id, typed_name, unit) values (${orgId}, ${definition}, 'signups', 'count')`;
    const group = randomUUID();
    await sql`insert into same_problem_members (org_id, request_id, group_id, added_by) values (${orgId}, ${open}, ${group}, ${userId}), (${orgId}, ${released}, ${group}, ${userId})`;
    await sql`insert into same_problem_events (org_id, request_id, kind, other_request_id, other_request_number, actor_id) values (${orgId}, ${open}, 'linked', ${released}, 2, ${userId})`;
    await sql`insert into saved_views (org_id, owner_id, name, filters) values (${orgId}, ${memberId}, 'Mine', ${sql.json({ status: "done", project: "all" })})`;
    await sql`insert into request_subscriptions (org_id, request_id, user_id, state) values (${orgId}, ${open}, ${memberId}, 'subscribed')`;
    await sql`insert into quarter_notes (org_id, year, quarter, body, edited_by) values (${orgId}, 2026, 4, 'Note', ${userId})`;
    await sql`insert into first_run_progress (org_id, user_id, guide) values (${orgId}, ${memberId}, 'joined')`;
    await sql`insert into standard_metrics_switched_off (org_id, user_id, metric_key) values (${orgId}, ${memberId}, 'csat')`;
    await sql`insert into delivery_preferences (org_id, user_id, channel) values (${orgId}, ${memberId}, 'off')`;
    await sql`insert into delivery_log (org_id, user_id, request_id, item_key, channel, outcome) values (${orgId}, ${memberId}, ${open}, 'review', 'email', 'would_send')`;
    await sql`insert into slack_connections (org_id, team_id, team_name, token_ciphertext, connected_by) values (${orgId}, 'T1', 'Team', 'v1:a:b:c', ${userId})`;
    await sql`insert into workspace_billing (org_id) values (${orgId}) on conflict do nothing`;
    await sql`insert into free_request_allowances (allowance_key, kind, org_id) values (${`${randomUUID()}.test`}, 'company_domain', ${orgId})`;
    return { orgId, admin };
  }

  /** Every row of the workspace, by table: its own row, every table with a workspace column, and its Requests' comments. */
  async function rowsOf(orgId: string) {
    const columns = await sql`
      select c.table_name, c.column_name from information_schema.columns c
      join pg_tables t on t.schemaname = c.table_schema and t.tablename = c.table_name
      where c.table_schema = 'public' and c.column_name in ('org_id', 'organization_id') order by c.table_name`;
    const rows: Record<string, readonly unknown[]> = {
      organizations: await sql`select * from organizations where id = ${orgId}`,
      comments:
        await sql`select comments.* from comments join requests on requests.id = comments.request_id where requests.org_id = ${orgId} order by comments.id`,
    };
    for (const { table_name: table, column_name: column } of columns)
      rows[table] = (
        await sql`select to_jsonb(t) as row from ${sql(table)} t where ${sql(column)} = ${orgId} order by to_jsonb(t)::text`
      ).map((found) => found.row);
    return rows;
  }
  const tablesWithRows = (rows: Record<string, readonly unknown[]>) =>
    Object.keys(rows)
      .filter((table) => rows[table].length > 0)
      .sort();

  it("leaves no row for the workspace, with released and Closed Requests in it, and touches no other workspace's rows", async () => {
    const { orgId, admin } = await filledWorkspace("closing");
    const { orgId: otherId } = await filledWorkspace("staying");
    const [before, otherBefore] = [await rowsOf(orgId), await rowsOf(otherId)];
    expect(tablesWithRows(before)).toEqual(Object.keys(before).sort());
    const requestIds = (await sql`select id from requests where org_id = ${orgId}`).map((row) => row.id);

    const [found] = await run("find-workspace", { person_email: admin.person.email });
    expect(found.map((row) => [row.id, Number(row.people)])).toEqual([[orgId, 2]]);
    await run("delete-workspace", { org_id: orgId });

    expect(tablesWithRows(await rowsOf(orgId))).toEqual([]);
    expect(await sql`select id from comments where request_id in ${sql(requestIds)}`).toEqual([]);
    expect(await rowsOf(otherId)).toEqual(otherBefore);
    const [[check]] = await run("check-workspace", { org_id: orgId });
    expect(Object.values(check).map(Number)).toEqual([0, 0, 2]);
  });

  it("leaves the protections on other workspaces' records as they were", async () => {
    const { orgId } = await filledWorkspace("protected");
    const { orgId: goneId } = await filledWorkspace("gone");
    await run("delete-workspace", { org_id: goneId });
    await expect(sql`delete from requests where org_id = ${orgId} and release_state is not null`).rejects.toThrow(
      "Release history is immutable",
    );
    await expect(sql`delete from requests where org_id = ${orgId} and exception_closure is not null`).rejects.toThrow(
      "Closed Request is immutable",
    );
  });

  it("keeps the accounts of the people who were in it", async () => {
    const { orgId, admin } = await filledWorkspace("people");
    await run("delete-workspace", { org_id: orgId });
    expect(await sql`select full_name, email from profiles where id = ${admin.userId}`).toEqual([
      { full_name: admin.person.name, email: admin.person.email },
    ]);
    expect((await signIn(new AuthBrowser(), admin.person)).status).toBe(200);
  });
});
