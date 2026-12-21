// The cutover kit's test setup (#411): a scratch database copied from this checkout's lane_test database, with the
// folder standing in for its bucket. Every scratch thing is dropped afterwards, by its exact name; one a killed run
// left is dropped by the next, from its recorded name. The shared lane_test is only read. #540: running the kit is
// in test-kit-run.ts, exports in test-kit-exports.ts, reads of a scratch database in test-kit-catalog.ts.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { buildLocalBaseline } from "../../src/test/local-baseline";
import { migrationPlan } from "../../src/test/migration-plan";
import { requireTestDatabase } from "../../src/test/test-database";
import type { CutoverMigration } from "./migrations.mts";
import { forgetThrowaway, leftThrowaways, recordThrowaway } from "./throwaways.mts";

const MIGRATIONS = path.resolve(__dirname, "../../src/db/migrations");

/** A password made up for the tests. A local server that trusts its socket ignores it; it must never be printed. */
export const MADE_UP_PASSWORD = "made-up-rehearsal-password-411";

export type Scratch = Readonly<{
  /** The scratch database's connection string, as Nikhil would copy it. */
  url: string;
  database: string;
  /** A client on the scratch database, for arranging rows and checking what changed. */
  sql: ReturnType<typeof postgres>;
  /** The folder standing in for request-attachments. */
  folder: string;
  drop: () => Promise<void>;
}>;

function serverUrl(database: string): URL {
  const target = requireTestDatabase(process.env.DATABASE_URL);
  const url = new URL(target.url);
  url.pathname = `/${database}`;
  return url;
}

/** The local server's postgres database, as Nikhil would copy it for a rehearsal's throwaway copy. */
export function localServerUrl(): string {
  const url = serverUrl("postgres");
  if (!url.password) url.password = MADE_UP_PASSWORD;
  return url.toString();
}

/** Runs a pg tool on the local server with this checkout's test credentials and no inherited PG* setting. */
function localTool(tool: "psql" | "pg_restore" | "pg_dump", args: string[], input?: string): Buffer {
  const url = serverUrl("postgres");
  const env = {
    PATH: process.env.PATH,
    NODE_ENV: process.env.NODE_ENV,
    PGPASSWORD: decodeURIComponent(url.password),
    PGPASSFILE: path.join(tmpdir(), "lane-no-pgpass"),
  };
  const connection = [
    "--host",
    url.hostname,
    "--port",
    url.port || "5432",
    "--username",
    decodeURIComponent(url.username),
    "--no-password",
  ];
  return execFileSync(tool, [...connection, ...args], { env, input, stdio: ["pipe", "pipe", "pipe"] });
}

/**
 * Where the scratch databases' names are recorded (throwaways.mts) until they are dropped, so that a later run drops,
 * by exact name, what a test run killed outright left. A database nobody recorded is never dropped.
 */
const SCRATCH_RECORDS = path.join(tmpdir(), "lane-cutover-test-databases");

function localServer(): { host: string; port: number } {
  const url = serverUrl("postgres");
  return { host: url.hostname, port: Number(url.port || "5432") };
}

function dropScratchDatabase(database: string): void {
  localTool("psql", ["-X", "-q", "--dbname", "postgres", "-c", `drop database if exists "${database}" with (force)`]);
  // The role handToOwner made, named as the database: it owned objects only in that database, so it drops now.
  localTool("psql", ["-X", "-q", "--dbname", "postgres", "-c", `drop role if exists "${database}"`]);
  forgetThrowaway(SCRATCH_RECORDS, database);
}

/** A new scratch database's name, recorded before it is made. First drops what dead runs recorded and left. */
function newScratchDatabase(): string {
  for (const { database } of leftThrowaways(SCRATCH_RECORDS, localServer())) dropScratchDatabase(database);
  const database = `lane_rehearsal_test_${randomBytes(6).toString("hex")}`;
  recordThrowaway(SCRATCH_RECORDS, database, localServer());
  return database;
}

/**
 * Builds `database` as lane_test is reset (src/test/global-setup.ts), stopping before migration `stopBefore`: an
 * environment as it stands before the cutover applies that migration, with the same fixtures.
 */
function buildBefore(database: string, stopBefore: CutoverMigration): void {
  const psql = (args: string[], input?: string) =>
    localTool("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", ...args], input);
  psql(["--dbname", "postgres", "-c", `create database "${database}" template template0`]);
  psql([
    "--dbname",
    database,
    "-c",
    "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF; IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; END $$",
  ]);
  psql(
    ["--dbname", database],
    buildLocalBaseline(readFileSync(path.resolve(__dirname, "../../src/db/baseline.sql"), "utf8")),
  );
  psql(["--dbname", database, "-c", "DROP EVENT TRIGGER IF EXISTS ensure_rls"]);
  const earlier = readdirSync(MIGRATIONS).filter((file) => /^\d{4}_/.test(file) && file.slice(0, 4) < stopBefore);
  for (const file of migrationPlan(earlier)) psql(["--dbname", database, "-f", file]);
}

/**
 * Creates a scratch database and an empty folder. The database is a copy of this checkout's lane_test (schema,
 * grants, policies and fixtures, at the latest migration), or with `stopBefore` ("0055", say) one built the same way
 * that stops before that migration: an environment at the one before it, whatever migrations come later.
 * `withoutGuests` deletes the fixtures' Guest rows (deleteGuestRows), as an environment stands when it is exported.
 */
export async function makeScratch(
  options: { stopBefore?: CutoverMigration; withoutGuests?: boolean } = {},
): Promise<Scratch> {
  const template = requireTestDatabase(process.env.DATABASE_URL).database;
  const database = newScratchDatabase();
  const admin = postgres(serverUrl("postgres").toString(), { max: 1, prepare: false, onnotice: () => {} });
  try {
    if (options.stopBefore) buildBefore(database, options.stopBefore);
    // A template copy needs nobody else on lane_test; an earlier test file's pool may take a moment to close.
    else
      for (let attempt = 0; ; attempt++) {
        try {
          await admin.unsafe(`create database "${database}" template "${template}"`);
          break;
        } catch (error) {
          if (attempt >= 20 || !/being accessed by other users/.test(String(error))) throw error;
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
  } finally {
    await admin.end();
  }
  const url = serverUrl(database);
  if (!url.password) url.password = MADE_UP_PASSWORD;
  const sql = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });
  const folder = mkdtempSync(path.join(tmpdir(), "lane_rehearsal_"));
  if (options.withoutGuests) await deleteGuestRows(sql);
  return {
    url: url.toString(),
    database,
    sql,
    folder,
    drop: async () => {
      await sql.end();
      rmSync(folder, { recursive: true, force: true });
      dropScratchDatabase(database);
    },
  };
}

/**
 * Deletes the Guest rows a scratch database built before 0066 holds from its fixtures (free-requests-fixtures.sql,
 * request-subscriptions-fixtures.sql), as an environment runs the Guest delete script before its export (#668). 0066
 * refuses while any Guest submission, Guest member or Guest invitation is left, so a rehearsal of an export that holds
 * one fails there. The fixtures' Guest submissions are neither released nor Closed, and nothing follows them up.
 *
 * It isn't scripts/guests/delete-guests.sql, the one deletion an environment runs: the kit's scratch databases stop as
 * early as 0054, before the member, invitation and request_subscriptions tables that file names exist.
 */
export async function deleteGuestRows(sql: Scratch["sql"]): Promise<void> {
  const [{ members }] = await sql<{ members: boolean }[]>`select to_regclass('public.member') is not null as members`;
  await sql`delete from public.requests where guest_submission`;
  if (!members) return;
  await sql`delete from public.member where role = 'guest'`;
  await sql`delete from public.invitation where role = 'guest'`;
}

export type Owner = Readonly<{
  /** The scratch database's connection string as its owner, as Nikhil would copy Supabase's for postgres. */
  url: string;
  /** A client on the scratch database as its owner. */
  sql: ReturnType<typeof postgres>;
}>;

/**
 * Hands every table and function in the scratch database's public schema to a login role that owns them and isn't
 * a superuser, as Supabase's postgres owns Lane's and isn't one (on 2026-11-29 it was refused session_replication_role).
 * The role is named as the database and dropped with it, by that exact name.
 */
export async function handToOwner(scratch: Scratch): Promise<Owner> {
  const role = scratch.database;
  const psql = (database: string, command: string) =>
    localTool("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "--dbname", database, "-c", command]);
  psql(
    "postgres",
    `create role "${role}" login nosuperuser nocreatedb nocreaterole noinherit password '${MADE_UP_PASSWORD}'`,
  );
  psql(scratch.database, `grant usage on schema public to "${role}"`);
  psql(
    scratch.database,
    `DO $$ DECLARE t record; BEGIN
      FOR t IN SELECT c.oid::regclass AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') LOOP
        EXECUTE format('ALTER TABLE %s OWNER TO %I', t.name, '${role}');
      END LOOP;
      -- Lane's migrations, run as postgres, made public's functions too (its checks call some of them).
      FOR t IN SELECT p.oid::regprocedure AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
          AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e') LOOP
        EXECUTE format('ALTER ROUTINE %s OWNER TO %I', t.name, '${role}');
      END LOOP;
    END $$`,
  );
  const url = serverUrl(scratch.database);
  url.username = role;
  url.password = MADE_UP_PASSWORD;
  const sql = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });
  return { url: url.toString(), sql };
}

/**
 * Changes the rows in a custom-format dump: restores it into a scratch database, runs `change` there, and dumps it
 * back over the same file, as pg_dump made it. For an export that is missing a row.
 */
export async function rewriteDump(dumpFile: string, change: (sql: Scratch["sql"]) => Promise<unknown>): Promise<void> {
  const database = newScratchDatabase();
  const url = serverUrl(database);
  try {
    localTool("psql", [
      "-X",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "--dbname",
      "postgres",
      "-c",
      `create database "${database}" template template0`,
    ]);
    // The dump makes public itself.
    localTool("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "--dbname", database, "-c", "drop schema public"]);
    localTool("pg_restore", ["--no-owner", "--no-acl", "--exit-on-error", "--dbname", database, dumpFile]);
    const sql = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });
    try {
      await change(sql);
    } finally {
      await sql.end();
    }
    rmSync(dumpFile);
    localTool("pg_dump", ["--dbname", database, "--format=custom", "--schema=public", "--file", dumpFile]);
  } finally {
    dropScratchDatabase(database);
  }
}
