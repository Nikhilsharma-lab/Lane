// Which migrations a database has, and 0055, the migration the cutover applies (#410 "apply"): Better Auth's
// tables and columns, after the duplicate-email check (#369), through psql in the file's own transaction, which
// stops at its first error and has a lock timeout. A failure leaves the database as it was. Increment 7's 0056 runs
// the same way (avatar-url.mts), and so do 0057–0066 (prd-and-metrics.mts).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readOnly, type Sql } from "./database.mts";
import type { DatabaseTarget } from "./environments.mts";
import { pgConnection, runTool } from "./tools.mts";

/** The migrations the cutover kit runs itself, through `apply` and `rehearse`. */
export type CutoverMigration =
  | "0055"
  | "0056"
  | "0057"
  | "0058"
  | "0059"
  | "0060"
  | "0061"
  | "0062"
  | "0063"
  | "0064"
  | "0065"
  | "0066";

/** Migrations that change only rows, so they leave nothing for SIGNS to probe. */
export const ROWS_ONLY: readonly string[] = ["0040", "0044"];

// What each migration leaves behind, as the 0035–0053 release kit probed them. A new migration adds its sign here
// in the same change (signs.test.ts fails without one).
export const SIGNS: Readonly<Record<string, string>> = {
  "0034":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='requests' and column_name='done_at'",
  "0035":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='request_expected_impact_revisions'",
  "0036":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='requests' and column_name='no_measurable_impact_reason'",
  "0037":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='metric_definitions'",
  "0038":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='metric_definition_aliases'",
  "0039":
    "select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='prediction_definition_ids'",
  "0041": "select count(*) from information_schema.tables where table_schema='public' and table_name='delivery_log'",
  "0042":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='slack_connections'",
  "0043": "select count(*) from information_schema.tables where table_schema='public' and table_name='quarter_notes'",
  // 0045 adds requests.guest_submission, which 0066 drops: its sign is the column, or 0066's check.
  "0045":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='requests' and column_name='guest_submission' or exists (select 1 from pg_constraint where conname='notifications_retired_guest_kind_check')",
  "0046":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='workspace_billing'",
  "0047":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='workspace_billing' and column_name='billing_period'",
  "0048":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='workspace_billing' and column_name='billed_seats'",
  "0049":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='workspace_billing' and column_name='plan_ends_at'",
  "0050":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='first_run_progress'",
  "0051":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='same_problem_members'",
  "0052": "select count(*) from information_schema.tables where table_schema='public' and table_name='saved_views'",
  "0053":
    "select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='valid_corrected_value'",
  // 0054 adds the custom pass/fail check to the v5 validator.
  "0054":
    "select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='request_measurement_valid_v5' and p.prosrc like '%''recovery'',''custom''%'",
  "0055":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='email_verified'",
  // 0056 drops profiles.avatar_url: its sign is the column's absence.
  "0056":
    "select count(*) from information_schema.tables t where t.table_schema='public' and t.table_name='profiles' and not exists (select 1 from information_schema.columns c where c.table_schema='public' and c.table_name='profiles' and c.column_name='avatar_url')",
  "0057":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='requests' and column_name='prd_url'",
  // 0058 gives request_measurement_ready() the Request's PRD: its sign is the four-argument function.
  "0058":
    "select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='request_measurement_ready' and p.pronargs=4",
  "0059":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='standard_metrics_switched_off'",
  // 0060 archives unused starter metrics; its sign is the widened history author check.
  "0060":
    "select count(*) from pg_constraint where conname='metric_definition_history_author_check' and pg_get_constraintdef(oid) like '%archived%'",
  // 0061 drops the two-argument request_measurement_ready(): its sign is that function's absence while the
  // four-argument one (0058) exists, so a database from before 0058, which has neither, doesn't count.
  "0061":
    "select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='request_measurement_ready' and p.pronargs=4 and not exists (select 1 from pg_proc q where q.pronamespace=s.oid and q.proname='request_measurement_ready' and q.pronargs=2)",
  "0062":
    "select count(*) from information_schema.tables where table_schema='public' and table_name='request_subscriptions'",
  // 0063 adds six notification kinds; its sign is the last of them.
  "0063":
    "select count(*) from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace s on s.oid=t.typnamespace where s.nspname='public' and t.typname='notification_type' and e.enumlabel='guest_submitted'",
  // 0064 adds four columns to delivery_preferences; its sign is the last of them.
  "0064":
    "select count(*) from information_schema.columns where table_schema='public' and table_name='delivery_preferences' and column_name='all_activity_on_since'",
  // 0065 lets an action subscribe a Viewer: its sign is 'viewer' in subscribe_to_request's body.
  "0065":
    "select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='subscribe_to_request' and p.prosrc like '%''viewer''%'",
  // 0066 drops the Guest-only schema: its sign is the check it adds, which refuses the retired Guest kinds.
  "0066": "select count(*) from pg_constraint where conname='notifications_retired_guest_kind_check'",
};

/** The migrations whose signs are present, in order. */
export async function presentMigrations(sql: Sql): Promise<string[]> {
  const present: string[] = [];
  for (const [migration, sign] of Object.entries(SIGNS)) {
    const [row] = await sql.unsafe(sign);
    if (Number(row.count) > 0) present.push(migration);
  }
  return present;
}

export const BETTER_AUTH_MIGRATION = path.resolve(import.meta.dirname, "../../src/db/migrations/0055_better_auth.sql");

/** The SHA256 of the 0055 file in this checkout, logged wherever it runs so the rehearsed file is the applied one. */
export const betterAuthMigrationSha256 = (): string => migrationSha256(BETTER_AUTH_MIGRATION);

/** Whether everything 0055 creates is there. */
export async function hasBetterAuth(sql: Sql): Promise<boolean> {
  const [row] = await sql<{ tables: number; columns: number; unique_email: boolean }[]>`
    select
      (select count(*)::int from information_schema.tables where table_schema = 'public'
        and table_name in ('session', 'account', 'verification', 'member', 'invitation', 'rate_limit')) as tables,
      (select count(*)::int from information_schema.columns where table_schema = 'public'
        and ((table_name = 'profiles' and column_name in ('email_verified', 'image', 'last_workspace_id'))
          or (table_name = 'organizations' and column_name in ('logo', 'metadata')))) as columns,
      to_regclass('public.profiles_email_unique') is not null as unique_email`;
  return row.tables === 6 && row.columns === 5 && row.unique_email;
}

/** Emails held by more than one profile once case is ignored: 0055's unique index would fail or split a person. */
export async function caseDuplicateEmails(sql: Sql): Promise<{ email: string; profiles: number }[]> {
  return sql<{ email: string; profiles: number }[]>`
    select lower(email) as email, count(*)::int as profiles from public.profiles
    where email is not null group by lower(email) having count(*) > 1 order by 1`;
}

/** A stop's lines for emails that differ only in case: what is wrong, then each email and how many profiles hold it. */
export function caseDuplicateLines(duplicates: readonly { email: string; profiles: number }[]): string[] {
  return [
    `profiles has ${duplicates.length} email(s) that differ only in case, so 0055's unique index would fail or split a person:`,
    ...duplicates.map(({ email, profiles }) => `  ${email} (${profiles} profiles)`),
  ];
}

export type BetterAuthOutcome =
  | Readonly<{ outcome: "already there" }>
  | Readonly<{ outcome: "applied" }>
  | Readonly<{ outcome: "duplicates"; duplicates: { email: string; profiles: number }[] }>;

/**
 * Brings `target` to 0055: nothing if it's already there; a stop, before 0055 runs, on a case-only duplicate email;
 * otherwise the file through psql -v ON_ERROR_STOP=1. Throws if psql fails, which rolls the whole file back.
 */
export async function applyBetterAuth(target: DatabaseTarget, pgpassFile: string): Promise<BetterAuthOutcome> {
  const { alreadyAt0055, duplicates } = await readOnly(target, async (read) => ({
    alreadyAt0055: await hasBetterAuth(read),
    duplicates: await caseDuplicateEmails(read),
  }));
  if (alreadyAt0055) return { outcome: "already there" };
  if (duplicates.length) return { outcome: "duplicates", duplicates };
  await runMigrationFile(target, pgpassFile, BETTER_AUTH_MIGRATION, "0055");
  return { outcome: "applied" };
}

/**
 * Runs a migration file through psql -v ON_ERROR_STOP=1. The file's own BEGIN … COMMIT is what makes a failure leave
 * nothing behind, so a file that lost it is refused. Throws if psql fails, which rolls the whole file back.
 */
export async function runMigrationFile(
  target: DatabaseTarget,
  pgpassFile: string,
  file: string,
  migration: CutoverMigration,
): Promise<void> {
  const text = readFileSync(file, "utf8");
  if (!/^BEGIN;$/m.test(text) || !/^SET LOCAL lock_timeout = /m.test(text) || !/^COMMIT;\s*$/m.test(text)) {
    throw new Error(
      `${migration} no longer runs in one transaction with a lock timeout (BEGIN; SET LOCAL lock_timeout …; COMMIT;). Nothing was applied.`,
    );
  }
  const pg = pgConnection(target, pgpassFile);
  try {
    await runTool("psql", [...pg.args, "--dbname", target.database, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", file], {
      env: pg.env,
    });
  } catch (error) {
    throw new Error(
      `${migration} stopped at its first error and was rolled back, so the database is as it was. ${(error as Error).message}`,
    );
  }
}

/** The SHA256 of a migration file in this checkout, logged wherever it runs so the rehearsed file is the applied one. */
export function migrationSha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}
