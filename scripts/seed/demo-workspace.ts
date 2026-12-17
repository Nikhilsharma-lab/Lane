// A demo workspace with believable data, so nobody has to type "test request" again. It makes "Copperline", a
// made-up B2B SaaS company for finance teams: eight made-up people in all four roles, four Projects, a Metrics
// library, labels, and 25 Requests across Open, In progress, Done, Measuring and Closed, with comments, PRD links,
// Guest submissions, a follow-up, releases and closing results.
//
//   pnpm seed:demo local     this checkout's local lane_test_* database (DATABASE_URL)
//   pnpm seed:demo staging   Lane Staging, from the main checkout's .env.staging.local
//
// It refuses production, and refuses to run twice. To start over, delete the workspace first with
// docs/operations/account-deletion/delete-a-workspace.md: its released and Closed Requests refuse an ordinary delete.
// Everything is written in one transaction: a failure leaves nothing behind.
//
// The made-up people sign in with one password, printed at the end (or LANE_DEMO_PASSWORD). Their addresses are
// on the reserved .example domain, so nothing can reach them, and their Inbox delivery is Off.

import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { hashPassword } from "better-auth/crypto";
import dotenv from "dotenv";
import postgres from "postgres";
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

const REQUESTS = [...FINISHED, ...ACTIVE];

const STAGING_REF = "jznepeqghjixcrpuddym";
const PRODUCTION_REF = "tcfwabpoiydvfqxhtkur";
const WORKSPACE = { name: "Copperline", slug: "copperline-demo" };

// ---------------------------------------------------------------------------------------------------------------
// Where it writes

type Target = { name: string; url: string; ssl: false | "require" };

function target(which: string | undefined): Target {
  if (which === "local") {
    const url = process.env.DATABASE_URL ?? "";
    const parsed = safeUrl(url);
    if (!parsed || !["localhost", "127.0.0.1"].includes(parsed.hostname) || !/^\/lane_test_/.test(parsed.pathname))
      refuse("`local` writes only to a lane_test_* database on localhost. Set DATABASE_URL to one.");
    return { name: `local database ${parsed.pathname.slice(1)}`, url, ssl: false };
  }
  if (which === "staging") {
    // The main checkout holds .env.staging.local; a worktree finds it through git's shared directory.
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
      encoding: "utf8",
    });
    const file = path.join(path.dirname(common.trim()), ".env.staging.local");
    let env: Record<string, string>;
    try {
      env = dotenv.parse(readFileSync(file));
    } catch {
      refuse(`There is no ${file}.`);
    }
    const url = (env.STAGING_DATABASE_URL || env.DATABASE_URL || "").replace(/^[\s"']+|[\s"']+$/g, "");
    const parsed = safeUrl(url);
    const names = parsed ? `${parsed.hostname} ${decodeURIComponent(parsed.username)}` : "";
    if (!parsed || !names.includes(STAGING_REF) || names.includes(PRODUCTION_REF))
      refuse(".env.staging.local has no Lane Staging database URL (STAGING_DATABASE_URL or DATABASE_URL).");
    return { name: "Lane Staging", url, ssl: "require" };
  }
  refuse("Say where: `pnpm seed:demo local` or `pnpm seed:demo staging`.");
}

function safeUrl(url: string) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** The seed refused its target or found the workspace already there. Nothing was written. */
class Refusal extends Error {}

function refuse(message: string): never {
  throw new Refusal(message);
}

// ---------------------------------------------------------------------------------------------------------------
// Writing it

async function seed(sql: postgres.TransactionSql, password: string) {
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

async function main() {
  const where = target(process.argv[2]);
  const password = process.env.LANE_DEMO_PASSWORD || `Copper-${randomBytes(9).toString("base64url")}`;
  if (password.length < 8) refuse("LANE_DEMO_PASSWORD needs at least 8 characters.");
  const sql = postgres(where.url, { ssl: where.ssl, max: 1, onnotice: () => {} });
  try {
    console.log(`[seed] Writing ${WORKSPACE.name} to ${where.name}…`);
    const { comments } = await sql.begin((tx) => seed(tx, password));
    const counts = REQUESTS.reduce<Record<string, number>>((all, r) => {
      const status = r.closure
        ? "Closed"
        : r.release
          ? "Measuring"
          : r.done
            ? "Done"
            : r.pickedUp
              ? "In progress"
              : "Open";
      all[status] = (all[status] ?? 0) + 1;
      return all;
    }, {});
    console.log(
      `[seed] Done: ${REQUESTS.length} Requests (${Object.entries(counts)
        .map(([s, n]) => `${n} ${s}`)
        .join(", ")}), ${comments} comments.`,
    );
    console.log(`\nSign in as any of these with the password  ${password}\n`);
    for (const key of Object.keys(PEOPLE) as Person[])
      console.log(`  ${PEOPLE[key].role.padEnd(7)} ${PEOPLE[key].name.padEnd(15)} ${emailOf(key)}`);
    console.log(`\nTo bring your own account in: sign in as ${emailOf("priya")}, then Settings → Members → Invite.`);
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Refusal ? `[seed] ${error.message} Nothing was written.` : error);
  process.exitCode = 1;
});
