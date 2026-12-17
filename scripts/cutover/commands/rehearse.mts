// `rehearse` (#410 runbook step 1, stories 25–28): proves an environment's latest export restores, before anything
// relies on it. It never reaches the environment: it decrypts the export into this run's owner-only folder, restores
// it into a throwaway lane_rehearsal_kit_… database on the local server (anon and authenticated created first, as the
// 2026-10-10 runbook did) and a throwaway folder, and checks every count and checksum against the manifest. Then it
// drills the rollback on the copy as the export was taken (#413, story 27; #516): it hands the copy to a role that
// owns its tables and isn't a superuser, as Supabase's postgres owns Lane's, runs runbook 3.10's check as that role,
// then, as that role, empties the copy, restores the export into it as `restore` does, and checks it again. Last, it
// applies every migration the copy lacks, in order (0055, 0056, then 0057–0061, #544, then 0062–0064, #630, then
// 0065, #661, then 0066, #668), and logs each one's SHA256 by migration, so that `apply` runs only a file a rehearsal
// of the latest export proved. The copy, its role (named as the copy) and the folder are dropped afterwards, after a
// pass, a stop, a failure or a signal; a copy whose rehearsal was killed outright is dropped by the next one, with its
// role, by its recorded name.
//
// The work is a list of stages (REHEARSAL_STAGES), run in order.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyDropAvatarUrl, avatarUrlLine, dropAvatarUrlSha256, hasDroppedAvatarUrl } from "../avatar-url.mts";
import { folderBucket } from "../bucket.mts";
import type { Command } from "../command.mts";
import { connect, inTransaction, readOnly, rowCounts } from "../database.mts";
import { emptyBucket, emptyTables } from "../emptying.mts";
import type { DatabaseTarget, Environment } from "../environments.mts";
import { DUMP, FILES, latestExport, MANIFEST, rowsPerTable, type FoundExport } from "../exports.mts";
import {
  applyBetterAuth,
  betterAuthMigrationSha256,
  caseDuplicateLines,
  type CutoverMigration,
  hasBetterAuth,
  presentMigrations,
} from "../migrations.mts";
import {
  applyLaterMigration,
  hasMigration,
  LATER_MIGRATIONS,
  type LaterMigration,
  laterMigrationSha256,
} from "../prd-and-metrics.mts";
import { checkAgainstManifest, openArchive, OWNER_CHECK, rollBack, type Rollback } from "../rollback.mts";
import { forgetThrowaway, leftThrowaways, recordThrowaway } from "../throwaways.mts";
import { listDump, pgConnection, runTool } from "../tools.mts";

/**
 * A rehearsal's throwaway copy, and what it was made from: what a rollback works on (its target is the copy, a
 * lane_rehearsal_kit_… database on the local server and a folder for the bucket), and the environment and export.
 * `owner` is the copy as the drill connects to it: as a role named as the copy, which the drill makes its owner.
 */
type RehearsalCopy = Rollback &
  Readonly<{
    environment: Environment;
    found: FoundExport;
    owner: DatabaseTarget;
    /** The migrations applied to the copy, in order, each with its file's SHA256. */
    applied: Partial<Record<CutoverMigration, string>>;
  }>;

/** One stage of a rehearsal. It gives back what it found wrong: nothing is a pass. A throw is a failure. */
type RehearsalStage = Readonly<{ name: string; run: (copy: RehearsalCopy) => Promise<string[]> }>;

const COPY_PREFIX = "lane_rehearsal_kit_";
/** Where each copy's name is recorded until it is dropped (throwaways.mts), in the working folder. */
const COPY_RECORDS = ".throwaway-copies";

/** Restores the export into the empty copy: the dump (without its own "SCHEMA public"), then every file. */
async function restoreIntoCopy(copy: RehearsalCopy): Promise<string[]> {
  const pg = pgConnection(copy.target.database, copy.pgpassFile);
  const dump = path.join(copy.opened, DUMP);
  const listFile = path.join(path.dirname(copy.opened), "restore.list");
  writeFileSync(listFile, (await listDump(dump, pg.env)).withoutPublicSchema, { mode: 0o600 });
  await runTool(
    "pg_restore",
    [
      ...pg.args,
      "--dbname",
      copy.target.database.database,
      "--no-owner",
      "--no-acl",
      "--exit-on-error",
      "--use-list",
      listFile,
      dump,
    ],
    { env: pg.env },
  );
  for (const file of copy.manifest.files) {
    await copy.target.bucket!.write(
      file.path,
      readFileSync(path.join(copy.opened, FILES, file.path)),
      file.contentType,
    );
  }
  return [];
}

/** The drill's first half, as `empty` and `empty-bucket` do it: every table in the copy and every file at 0. */
async function emptyCopy(copy: RehearsalCopy): Promise<string[]> {
  await emptyTables(copy.target.database);
  const { failures } = await emptyBucket(copy.target.bucket!);
  const tables = await readOnly(copy.target.database, rowCounts);
  const files = (await copy.target.bucket!.list()).length;
  return [
    ...failures,
    ...Object.entries(tables)
      .filter(([, rows]) => rows > 0)
      .map(([table, rows]) => `${table} still holds ${rows} rows after emptying.`),
    ...(files ? [`${files} files are still in the copy's folder after emptying.`] : []),
  ];
}

async function applyToCopy(copy: RehearsalCopy): Promise<string[]> {
  const outcome = await applyBetterAuth(copy.target.database, copy.pgpassFile);
  if (outcome.outcome === "duplicates")
    return [...caseDuplicateLines(outcome.duplicates), `Run state ${copy.environment} and settle them first.`];
  if (outcome.outcome === "already there") copy.print("The export already has 0055.");
  else copy.applied["0055"] = betterAuthMigrationSha256();
  return (await readOnly(copy.target.database, hasBetterAuth))
    ? []
    : ["0055 ran, but the copy doesn't have everything 0055 creates."];
}

async function applyLaterToCopy(copy: RehearsalCopy, migration: LaterMigration): Promise<string[]> {
  const outcome = await applyLaterMigration(copy.target.database, copy.pgpassFile, migration);
  if (outcome === "already there") copy.print(`The export already has ${migration}.`);
  else copy.applied[migration] = laterMigrationSha256(migration);
  return (await readOnly(copy.target.database, (sql) => hasMigration(sql, migration)))
    ? []
    : [`${migration} ran, but the copy doesn't have what it adds.`];
}

async function apply0056ToCopy(copy: RehearsalCopy): Promise<string[]> {
  const outcome = await applyDropAvatarUrl(copy.target.database, copy.pgpassFile);
  if (outcome.outcome === "values held") return [avatarUrlLine(outcome.rows)];
  if (outcome.outcome === "already there") copy.print("The export already has 0056.");
  else copy.applied["0056"] = dropAvatarUrlSha256();
  return (await readOnly(copy.target.database, hasDroppedAvatarUrl))
    ? []
    : ["0056 ran, but the copy still has profiles.avatar_url."];
}

/**
 * Makes the drill's role (named as the copy, never a superuser) the owner of every table and function in the copy's
 * public, as Lane's migrations, run as Supabase's postgres, made it there. Then runs runbook 3.10's check as it.
 */
async function handCopyToOwner(copy: RehearsalCopy): Promise<string[]> {
  const role = copy.owner.user;
  await inTransaction(copy.target.database, "read write", async (sql) => {
    await sql.unsafe(
      `create role "${role}" login nosuperuser nocreatedb nocreaterole noinherit password '${copy.owner.password}'`,
    );
    await sql.unsafe(`grant usage on schema public to "${role}"`);
    await sql.unsafe(`DO $$ DECLARE o record; BEGIN
      FOR o IN SELECT c.oid::regclass AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') LOOP
        EXECUTE format('ALTER TABLE %s OWNER TO %I', o.name, '${role}');
      END LOOP;
      FOR o IN SELECT p.oid::regprocedure AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
          AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e') LOOP
        EXECUTE format('ALTER ROUTINE %s OWNER TO %I', o.name, '${role}');
      END LOOP;
    END $$`);
  });
  const { result, superuser } = await readOnly(copy.owner, async (sql) => {
    const [check] = await sql.unsafe(OWNER_CHECK);
    const [me] = await sql`select rolsuper from pg_roles where rolname = current_user`;
    return { result: String(check.result), superuser: Boolean(me.rolsuper) };
  });
  copy.print(`Runbook 3.10's check, as ${role}: ${result}`);
  return [
    ...(superuser
      ? [`${role} is a superuser, so the drill wouldn't show the restore works as Supabase's postgres.`]
      : []),
    ...(/^tables \d+, not owned by you 0, functions you can't run 0$/.test(result)
      ? []
      : [`Runbook 3.10's check didn't pass as ${role}, which owns the copy.`]),
  ];
}

/** The copy as the drill's role reaches it: how `restore` reaches Supabase, as postgres. */
const asOwner = (copy: RehearsalCopy): RehearsalCopy => ({ ...copy, target: { ...copy.target, database: copy.owner } });

const REHEARSAL_STAGES: readonly RehearsalStage[] = [
  { name: "Restore the export into the copy", run: restoreIntoCopy },
  // Every table's rows and newest timestamps, and every file's path, size, type and SHA256, against the manifest.
  { name: "Check the copy against the manifest", run: checkAgainstManifest },
  {
    name: "Rollback drill: hand the copy to a role that owns its tables and isn't a superuser, as Supabase's postgres",
    run: handCopyToOwner,
  },
  { name: "Rollback drill: empty the copy", run: (copy) => emptyCopy(asOwner(copy)) },
  // The rollback `restore` runs, on the copy as the export was taken, as its owner, then the same check.
  {
    name: "Rollback drill: restore the export into the copy and check it again",
    run: (copy) => rollBack(asOwner(copy)),
  },
  // Every migration the copy lacks, in order, as the local superuser.
  { name: "Apply 0055 to the copy", run: applyToCopy },
  { name: "Apply 0056 to the copy", run: apply0056ToCopy },
  ...LATER_MIGRATIONS.map((migration) => ({
    name: `Apply ${migration} to the copy`,
    run: (copy: RehearsalCopy) => applyLaterToCopy(copy, migration),
  })),
];

/**
 * Drops the throwaway copies a rehearsal killed outright left behind: each by the exact name it recorded before
 * making it, once its process no longer runs, and the drill's role named as it. A database no rehearsal recorded is
 * never touched.
 */
async function dropLeftCopies(records: string, server: DatabaseTarget, print: (line: string) => void): Promise<void> {
  const left = leftThrowaways(records, server);
  if (!left.length) return;
  const sql = connect(server);
  try {
    for (const { database } of left) {
      await sql.unsafe(`drop database if exists "${database}" with (force)`);
      await sql.unsafe(`drop role if exists "${database}"`);
      forgetThrowaway(records, database);
      print(`Dropped ${database}, a throwaway copy an earlier, stopped rehearsal left.`);
    }
  } finally {
    await sql.end();
  }
}

async function createCopy(server: DatabaseTarget, name: string): Promise<void> {
  const sql = connect(server);
  try {
    // Supabase has these roles and the dump's policies name them; a plain local server may not. Never with a login.
    await sql.unsafe(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $$`);
    await sql.unsafe(`create database "${name}" template template0`);
  } finally {
    await sql.end();
  }
}

export const rehearse: Command = {
  name: "rehearse",
  usage:
    "rehearse <staging|production|rehearsal>   (restores that environment's latest export locally; asks for your local Postgres server)",
  environments: 1,
  bucket: false,
  connects: "local server",
  async run({
    environment,
    localServer,
    workingFolder,
    pgpassFile,
    privateFolder,
    atExit,
    print,
    logStep,
    stop: stopWith,
  }) {
    const server = localServer!;
    const stop = (problems: string[], detail: string, found?: FoundExport) =>
      stopWith(
        problems,
        "Rehearse: stop. Nothing outside the throwaway copy was touched. Don't apply any of 0055–0066 until a rehearsal passes.",
        { ...(found ? { export: found.name } : {}), detail },
      );
    const found = latestExport(workingFolder, environment);
    if (!found)
      return stop([`There is no export of ${environment} to rehearse. Run export ${environment} first.`], "no export");
    print(`Rehearsing ${found.name}.`);
    const records = path.join(workingFolder, COPY_RECORDS);
    await dropLeftCopies(records, server, print);

    const workspace = path.join(privateFolder, "rehearsal");
    const removeWorkspace = () => rmSync(workspace, { recursive: true, force: true });
    atExit(removeWorkspace);
    try {
      const opened = path.join(workspace, "archive");
      print("Decrypting. gpg asks for the export's passphrase.");
      const broken = await openArchive(found, opened);
      if (broken.length) return stop(broken, "the export isn't the one its manifest describes", found);

      const name = `${COPY_PREFIX}${process.pid}_${randomBytes(4).toString("hex")}`;
      const pg = pgConnection(server, pgpassFile);
      let dropped = false;
      const dropCopy = () => {
        if (dropped) return;
        execFileSync("dropdb", [...pg.args, "--maintenance-db", server.database, "--if-exists", "--force", name], {
          env: pg.env,
          stdio: "ignore",
        });
        // The drill's role owned objects only in the copy, so it drops once the copy has.
        execFileSync(
          "psql",
          [...pg.args, "--dbname", server.database, "-X", "-q", "-c", `drop role if exists "${name}"`],
          { env: pg.env, stdio: "ignore" },
        );
        forgetThrowaway(records, name);
        dropped = true;
      };
      atExit(dropCopy);
      const bucketFolder = path.join(workspace, "lane_rehearsal_bucket");
      mkdirSync(bucketFolder, { mode: 0o700 });
      // The drill's role signs in with a password made up for this run; its line joins the owner-only pgpass file.
      const owner: DatabaseTarget = {
        ...server,
        database: name,
        user: name,
        password: randomBytes(24).toString("hex"),
      };
      appendFileSync(pgpassFile, `${owner.host}:${owner.port}:${name}:${name}:${owner.password}\n`, { mode: 0o600 });
      const copy: RehearsalCopy = {
        environment,
        target: {
          environment: "rehearsal",
          label: "the throwaway copy",
          database: { ...server, database: name },
          bucket: folderBucket(bucketFolder),
        },
        found,
        manifest: JSON.parse(readFileSync(path.join(opened, MANIFEST), "utf8")),
        opened,
        pgpassFile,
        print,
        owner,
        applied: {},
      };
      // Recorded first, so that if this process is killed outright, the next rehearsal drops it by this name.
      recordThrowaway(records, name, server);
      await createCopy(server, name);
      print(`Throwaway copy: ${name} and ${bucketFolder}`);
      let copyMigration: string | null = null;
      try {
        for (const stage of REHEARSAL_STAGES) {
          const problems = await stage.run(copy);
          if (problems.length) return stop(problems, `${stage.name}: ${problems.length} problem(s)`, found);
          print(`${stage.name}: ok`);
        }
        copyMigration = (await readOnly(copy.target.database, presentMigrations)).at(-1) ?? null;
      } finally {
        dropCopy();
      }

      const { record } = found;
      logStep({
        result: "ok",
        export: found.name,
        counts: {
          tables: rowsPerTable(record.tables),
          files: record.files.length,
          copyMigration,
          appliedToCopy: Object.keys(copy.applied),
        },
        sha256: { archive: record.archive.sha256, dump: record.dump.sha256, ...copy.applied },
      });
      print(
        `Rehearse: ok. Every count and checksum matched ${found.name}, the rollback drill emptied the copy and restored it to match again, and the copy reached ${copyMigration}. The copy and its folder are dropped.`,
      );
      return "ok";
    } finally {
      removeWorkspace();
    }
  },
};
