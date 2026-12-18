// 0057–0061 (#544, spec #523), after 0056: a Request's PRD (0057), the four-argument readiness function beside the
// two-argument one the build before #523 calls (0058), the Standard metric switches table (0059), and the archive of
// unused starter metrics still named as Lane added them (0060). The kit applies each as it applies 0056: one per
// `apply`, after a rehearsal of the latest export proved the same file, through psql in the file's own transaction
// with a lock timeout. 0057–0059 change no rows, so the build before #523 runs on them; 0060 archives rows, so the
// export taken before it is its rollback. 0061 (#544 part 4), once #523 served production, drops the two-argument
// function: it changes no rows, but the build before #523 can't pick up a Request on it, so it ends the deployment
// rollback to that build. 0062–0064 (#630, spec #620) are Notifications': each Request's subscriber list, with its
// one-time backfill and the filing trigger (0062), six new Inbox kinds (0063), and Settings → Notifications' columns on
// delivery_preferences (0064). The build before #630 runs on all three: they add, and change nothing it reads. 0065
// (#661, spec #660) lets an action subscribe a Viewer, as it does an Admin or Member; it changes no rows, and the build
// before #661 runs on it. 0066 (#668, spec #660) drops the Guest-only schema and refuses while any Guest row is left,
// so the Guest delete script runs first, before the code without Guest is deployed (spec #660's rollout); a build
// before #664 reads the columns it drops, so it ends the deployment rollback to that build.
import { readFileSync } from "node:fs";
import path from "node:path";
import { readOnly, rolledBack, type Sql } from "./database.mts";
import type { DatabaseTarget } from "./environments.mts";
import { migrationSha256, runMigrationFile, SIGNS } from "./migrations.mts";

/** The migrations after 0056, in the order `apply` and `rehearse` run them. */
export const LATER_MIGRATIONS = [
  "0057",
  "0058",
  "0059",
  "0060",
  "0061",
  "0062",
  "0063",
  "0064",
  "0065",
  "0066",
] as const;
export type LaterMigration = (typeof LATER_MIGRATIONS)[number];

const FILES: Readonly<Record<LaterMigration, string>> = {
  "0057": "0057_request_prd.sql",
  "0058": "0058_request_prd_pickup.sql",
  "0059": "0059_standard_metric_switches.sql",
  "0060": "0060_archive_unused_starter_metrics.sql",
  "0061": "0061_drop_two_argument_measurement_ready.sql",
  "0062": "0062_request_subscriptions.sql",
  "0063": "0063_new_inbox_kinds.sql",
  "0064": "0064_notification_settings.sql",
  "0065": "0065_viewers_subscribed.sql",
  "0066": "0066_drop_guest_schema.sql",
};

export const laterMigrationFile = (migration: LaterMigration): string =>
  path.resolve(import.meta.dirname, "../../src/db/migrations", FILES[migration]);

export const laterMigrationSha256 = (migration: LaterMigration): string =>
  migrationSha256(laterMigrationFile(migration));

/** Whether the database has what the migration adds: its sign, as `state` probes it. */
export async function hasMigration(sql: Sql, migration: LaterMigration): Promise<boolean> {
  const [row] = await sql.unsafe(SIGNS[migration]);
  return Number(row.count) > 0;
}

/** What `apply` prints before a migration runs, and logs in its counts. */
export type PreCheck = Readonly<{ lines: string[]; counts: Record<string, unknown> }>;

/** 0057's unique (id, request_id) builds an index over every row of request_attachments, so it says how many. */
async function requestAttachments(target: DatabaseTarget): Promise<PreCheck> {
  const rows = await readOnly(target, async (sql) => {
    const [row] = await sql<{ rows: number }[]>`select count(*)::int as rows from public.request_attachments`;
    return row.rows;
  });
  return {
    lines: [
      `0057 changes no rows. Its unique (id, request_id) builds an index over request_attachments' ${rows} row(s).`,
    ],
    counts: { requestAttachments: rows },
  };
}

/**
 * How many starter metrics 0060 would archive in each workspace, by the migration's own selection: the file's
 * statements from its list of starters up to the archive, run in a transaction that is always rolled back.
 */
export async function startersToArchive(target: DatabaseTarget): Promise<{ orgId: string; starters: number }[]> {
  const text = readFileSync(laterMigrationFile("0060"), "utf8");
  const start = text.indexOf("CREATE TEMP TABLE starter_metrics");
  const end = text.indexOf("WITH archived AS (");
  if (start < 0 || end < start)
    throw new Error("0060 no longer selects its starter metrics as the kit reads them. Nothing was applied.");
  return rolledBack(target, async (sql) => {
    await sql.unsafe("SET LOCAL lock_timeout = '5s'");
    await sql.unsafe(text.slice(start, end));
    return sql<{ orgId: string; starters: number }[]>`
      select org_id as "orgId", count(*)::int as starters from unused_starters group by org_id order by org_id`;
  });
}

async function startersLines(target: DatabaseTarget): Promise<PreCheck> {
  const workspaces = await startersToArchive(target);
  const total = workspaces.reduce((sum, { starters }) => sum + starters, 0);
  return {
    lines: [
      `0060 would archive ${total} starter metric(s) that no Request uses and no one renamed, in ${workspaces.length} workspace(s).`,
      ...workspaces.map(({ orgId, starters }) => `  ${orgId}: ${starters}`),
    ],
    counts: {
      startersToArchive: total,
      startersToArchiveByWorkspace: Object.fromEntries(workspaces.map(({ orgId, starters }) => [orgId, starters])),
    },
  };
}

/** 0061 reads nothing first: it says what it gives up, since the deployment rollback it ends isn't in the database. */
const ROLLBACK_ENDS: PreCheck = {
  lines: [
    "0061 changes no rows. Once it has run, a build before #523 can't pick up a Request: roll the deployment back only to #523's build or later.",
  ],
  counts: {},
};

/** 0062's backfill subscribes the people already on every Request, once, so it says how many Requests there are. */
async function requestsToBackfill(target: DatabaseTarget): Promise<PreCheck> {
  const rows = await readOnly(target, async (sql) => {
    const [row] = await sql<{ rows: number }[]>`select count(*)::int as rows from public.requests`;
    return row.rows;
  });
  return {
    lines: [
      `0062 subscribes, once, the people already on each of ${rows} Request(s): the Requester, a Guest submitter, whoever picked it up, member Reviewers and commenters.`,
    ],
    counts: { requests: rows },
  };
}

/** 0064 keeps every saved Where, but Off stops letting Result due through (0041), so it says how many of each. */
async function savedChannels(target: DatabaseTarget): Promise<PreCheck> {
  const channels = await readOnly(target, async (sql) => {
    const rows = await sql<{ channel: string; rows: number }[]>`
      select channel, count(*)::int as rows from public.delivery_preferences group by channel`;
    return Object.fromEntries(rows.map((row) => [row.channel, row.rows]));
  });
  const [email, slack, off] = [channels.email ?? 0, channels.slack ?? 0, channels.off ?? 0];
  return {
    lines: [
      `0064 keeps each saved Where: ${email} Email, ${slack} Slack, ${off} Off. Off now sends nothing, Result due included, and returns to Email when switched back on.`,
    ],
    counts: { deliveryPreferences: { email, slack, off } },
  };
}

/**
 * 0066 refuses while any Guest row is left, so it says how many are; and since a build before #664 reads the columns it
 * drops, it says where a deployment rollback can go once it has run.
 */
async function guestRowsLeft(target: DatabaseTarget): Promise<PreCheck> {
  const left = await readOnly(target, async (sql) => {
    const [row] = await sql<{ submissions: number; members: number; invitations: number }[]>`
      select (select count(*)::int from public.requests where guest_submission) as submissions,
        (select count(*)::int from public.member where role = 'guest') as members,
        (select count(*)::int from public.invitation where role = 'guest') as invitations`;
    return row;
  });
  return {
    lines: [
      `0066 deletes no rows. Guest rows left, which stop it at anything but 0: ${left.submissions} Guest submission(s), ${left.members} Guest member(s), ${left.invitations} Guest invitation(s).`,
      "Once 0066 has run, a build before #664 can't run on the schema: roll the deployment back only to #664's build or later.",
    ],
    counts: {
      guestSubmissions: left.submissions,
      guestMembers: left.members,
      guestInvitations: left.invitations,
    },
  };
}

/**
 * What `apply` reads and prints before each migration runs. 0058, 0059, 0063 and 0065 add or change only a function,
 * an empty table and enum values.
 */
export function preCheck(target: DatabaseTarget, migration: LaterMigration): Promise<PreCheck> {
  if (migration === "0057") return requestAttachments(target);
  if (migration === "0060") return startersLines(target);
  if (migration === "0061") return Promise.resolve(ROLLBACK_ENDS);
  if (migration === "0062") return requestsToBackfill(target);
  if (migration === "0064") return savedChannels(target);
  if (migration === "0066") return guestRowsLeft(target);
  return Promise.resolve({ lines: [], counts: {} });
}

/**
 * Brings `target` to `migration`: nothing if it's already there; otherwise the file through psql -v ON_ERROR_STOP=1.
 * Throws if psql fails, which rolls the whole file back.
 */
export async function applyLaterMigration(
  target: DatabaseTarget,
  pgpassFile: string,
  migration: LaterMigration,
): Promise<"already there" | "applied"> {
  if (await readOnly(target, (sql) => hasMigration(sql, migration))) return "already there";
  await runMigrationFile(target, pgpassFile, laterMigrationFile(migration), migration);
  return "applied";
}
