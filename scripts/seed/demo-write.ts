// Writes Copperline, the demo workspace, in the transaction it is given: the people, Projects, labels and Metrics
// library, then the Requests and their comments. `demo-workspace.ts` chooses the database and runs it.

import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type postgres from "postgres";
import {
  at,
  emailOf,
  LABELS,
  labelId,
  METRICS,
  metricId,
  PEOPLE,
  personId,
  PROJECTS,
  projectId,
  type LabelKey,
  type Metric,
  type Person,
  type Project,
} from "./demo-cast";
import { requestRow } from "./demo-request-row";
import { ACTIVE } from "./demo-requests-active";
import { FINISHED } from "./demo-requests-finished";

export const REQUESTS = [...FINISHED, ...ACTIVE];
export const WORKSPACE = { name: "Copperline", slug: "copperline-demo" };

/** The seed refused its target or found the workspace already there. Nothing was written. */
export class Refusal extends Error {}

export function refuse(message: string): never {
  throw new Refusal(message);
}

export async function seed(sql: postgres.TransactionSql, password: string) {
  const [taken] = await sql`select 1 from organizations where slug = ${WORKSPACE.slug}`;
  if (taken)
    refuse(
      `${WORKSPACE.name} is already there. To start over, delete it first (docs/operations/account-deletion/delete-a-workspace.md).`,
    );
  const emails = Object.keys(PEOPLE).map((key) => emailOf(key as Person));
  const [existing] = await sql`select email from profiles where email in ${sql(emails)}`;
  if (existing) refuse(`Someone already has ${existing.email}.`);

  const orgId = randomUUID();
  const founded = at(110, 9);
  await sql`insert into organizations ${sql({
    id: orgId,
    name: WORKSPACE.name,
    slug: WORKSPACE.slug,
    owner_id: personId.priya,
    plan: "free",
    created_at: founded,
    updated_at: founded,
  })}`;

  const hash = await hashPassword(password);
  for (const [key, person] of Object.entries(PEOPLE) as [Person, (typeof PEOPLE)[Person]][]) {
    const id = personId[key];
    const joined = key === "priya" ? founded : at(108 - Object.keys(PEOPLE).indexOf(key), 11);
    await sql`insert into profiles ${sql({
      id,
      full_name: person.name,
      email: emailOf(key),
      role: person.label,
      email_verified: true,
      last_workspace_id: orgId,
      created_at: joined,
      updated_at: joined,
    })}`;
    await sql`insert into account ${sql({
      id: randomUUID(),
      account_id: id,
      provider_id: "credential",
      user_id: id,
      password: hash,
      created_at: joined,
      updated_at: joined,
    })}`;
    await sql`insert into member ${sql({ id: randomUUID(), organization_id: orgId, user_id: id, role: person.role, created_at: joined })}`;
    await sql`insert into first_run_progress ${sql({
      org_id: orgId,
      user_id: id,
      guide: key === "priya" ? "first_request" : "joined",
      completed_at: joined,
    })}`;
    await sql`insert into delivery_preferences ${sql({ org_id: orgId, user_id: id, channel: "off" })}`;
  }

  for (const [key, project] of Object.entries(PROJECTS) as [Project, (typeof PROJECTS)[Project]][])
    await sql`insert into projects ${sql({
      id: projectId[key],
      org_id: orgId,
      name: project.name,
      description: project.description,
      created_by: personId.priya,
      created_at: at(107, 12),
    })}`;

  for (const [key, label] of Object.entries(LABELS) as [LabelKey, (typeof LABELS)[LabelKey]][])
    await sql`insert into workspace_labels ${sql({
      id: labelId[key],
      org_id: orgId,
      name: label.name,
      colour: label.colour,
      created_by: personId.priya,
      created_at: at(107, 13),
    })}`;

  for (const [key, metric] of Object.entries(METRICS) as [Metric, (typeof METRICS)[Metric]][]) {
    const created = at(106, 14);
    await sql`insert into metric_definitions ${sql({
      id: metricId[key],
      org_id: orgId,
      name: metric.name,
      unit: metric.unit,
      how_counted: metric.how,
      created_by: personId.priya,
      created_at: created,
      updated_at: created,
    })}`;
    await sql`insert into metric_definition_history ${sql({
      org_id: orgId,
      definition_id: metricId[key],
      revision: 1,
      kind: "created",
      before: null,
      after: sql.json({
        name: metric.name,
        unit: metric.unit,
        link: null,
        howCounted: metric.how,
        archivedAt: null,
        mergedIntoId: null,
      }),
      author_id: personId.priya,
      created_at: created,
    })}`;
  }

  // Oldest first, so the saved codes (allocated on insert) follow the order the Requests were filed in.
  const requestId = Object.fromEntries(REQUESTS.map(({ key }) => [key, randomUUID()]));
  const ordered = [...REQUESTS].sort((a, b) => b.created - a.created);
  let comments = 0;
  for (const seedRow of ordered) {
    await sql`insert into requests ${sql(requestRow(seedRow, orgId, requestId, (value) => sql.json(value as postgres.JSONValue)))}`;
    for (const [author, days, body] of seedRow.comments ?? []) {
      await sql`insert into comments ${sql({ request_id: requestId[seedRow.key], author_id: personId[author], body, created_at: at(days, 15) })}`;
      comments++;
    }
  }
  return { orgId, comments };
}
