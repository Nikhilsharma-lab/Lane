// The rollback (#410 "restore", "Rollback"; stories 63–65), shared by `restore` and `rehearse`'s drill: open an
// export, empty the target (every public table, Better Auth's included, and every object), restore the export's data
// into the schema as it stands (0055 stays, #335 Q2), re-upload every file under its path and content type, and check
// every count and checksum against the manifest.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { extractTar } from "./archive.mts";
import type { Target } from "./command.mts";
import { readOnly, totalRows } from "./database.mts";
import { emptyBucket, emptyTables } from "./emptying.mts";
import {
  DUMP,
  fileDifferences,
  fileSha256,
  FILES,
  MANIFEST,
  readTables,
  tableDifferences,
  type FoundExport,
  type Manifest,
} from "./exports.mts";
import { decrypt } from "./gpg.mts";
import { pgConnection, runTool } from "./tools.mts";

/**
 * Decrypts the export into `opened` and checks it is the export the manifest beside it describes. Gives back what
 * is wrong with it; nothing is restored from an export that has anything wrong.
 */
export async function openArchive(found: FoundExport, opened: string): Promise<string[]> {
  const { record } = found;
  const archive = path.join(found.folder, record.archive.file);
  if ((await fileSha256(archive)) !== record.archive.sha256) {
    return [`The archive's SHA256 isn't the one exported (${record.archive.sha256}). Export again.`];
  }
  mkdirSync(opened, { recursive: true, mode: 0o700 });
  let names: string[] = [];
  await decrypt(archive, async (plain) => {
    names = await extractTar(plain, opened);
  });
  const problems: string[] = [];
  // The manifest beside the archive is the one packed inside it, plus the archive's own checksum.
  const recorded = Object.fromEntries(Object.entries(record).filter(([key]) => key !== "archive"));
  const packed = JSON.parse(readFileSync(path.join(opened, MANIFEST), "utf8"));
  if (JSON.stringify(packed) !== JSON.stringify(recorded))
    problems.push("The manifest inside the archive isn't the one beside it. Export again.");
  const expected = [MANIFEST, DUMP, ...record.files.map((file) => `${FILES}/${file.path}`)].sort();
  if (JSON.stringify(names) !== JSON.stringify(expected))
    problems.push(`The archive holds ${names.length} entries; its manifest lists ${expected.length}. Export again.`);
  if ((await fileSha256(path.join(opened, DUMP))) !== record.dump.sha256)
    problems.push("The dump's SHA256 isn't the one in the manifest. Export again.");
  return problems;
}

/**
 * Every table's rows and newest timestamps, and every file's path, size, type and SHA256 (downloaded again), against
 * the manifest. A table the export doesn't have counts only if it holds rows.
 */
export async function checkAgainstManifest({
  target,
  manifest,
}: Pick<Rollback, "target" | "manifest">): Promise<string[]> {
  const tables = await readOnly(target.database, readTables);
  const bucket = target.bucket!;
  const objects = [];
  for (const object of await bucket.list()) {
    const bytes = await bucket.read(object.path);
    objects.push({ ...object, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  return [...tableDifferences(manifest.tables, tables), ...fileDifferences(manifest.files, objects)];
}

/**
 * Runbook 3.10's check, pasted into Supabase's SQL Editor (which runs as postgres) and run by rehearse's drill as the
 * copy's owner: read-only, one row. What the restore needs of whoever runs it: to own every table in public (to drop
 * and add its foreign keys and disable its triggers) and to be allowed to run every function its checks and defaults
 * call (some have EXECUTE revoked from PUBLIC). Expected: `tables <n>, not owned by you 0, functions you can't run 0`.
 */
export const OWNER_CHECK = `select format('tables %s, not owned by you %s, functions you can''t run %s',
  count(*),
  count(*) filter (where pg_get_userbyid(c.relowner) <> current_user),
  (select count(distinct d.refobjid) from pg_depend d
    left join pg_constraint k on d.classid = 'pg_constraint'::regclass and k.oid = d.objid
    left join pg_attrdef a on d.classid = 'pg_attrdef'::regclass and a.oid = d.objid
    join pg_class t on t.oid = coalesce(k.conrelid, a.adrelid)
    where d.refclassid = 'pg_proc'::regclass and t.relnamespace = 'public'::regnamespace and t.relkind in ('r', 'p')
      and not has_function_privilege(d.refobjid, 'execute'))) as result
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p');`;

/**
 * How the rows load, in psql's one transaction, with nothing a table's owner can't do (Supabase's postgres owns
 * Lane's tables and isn't a superuser; on 2026-11-29 Lane Staging refused it session_replication_role). It reads
 * every foreign key of public's tables, as pg_get_constraintdef gives it with every name qualified, and every user
 * trigger's state, then drops those keys and disables those triggers, so the tables load in any order and no trigger
 * rewrites a timestamp or refuses a row. After the data-only restore (rows.sql, beside this script) it puts each
 * trigger back in its state and adds each key back as it was, which checks every row against it. Any error stops
 * psql, and the transaction rolls back: the drops and disables with it. Errors are terse, without context, so psql
 * never echoes a row it refused.
 */
const LOAD_ROWS = String.raw`\set VERBOSITY terse
\set SHOW_CONTEXT never
SELECT pg_catalog.set_config('search_path', '', true);
SELECT
  coalesce(pg_catalog.string_agg(pg_catalog.format('ALTER TABLE %s DROP CONSTRAINT %I;', k.conrelid::pg_catalog.regclass, k.conname), E'\n' ORDER BY k.oid), '') AS drop_foreign_keys,
  coalesce(pg_catalog.string_agg(pg_catalog.format('ALTER TABLE %s ADD CONSTRAINT %I %s;', k.conrelid::pg_catalog.regclass, k.conname, pg_catalog.pg_get_constraintdef(k.oid)), E'\n' ORDER BY k.oid), '') AS add_foreign_keys
FROM pg_catalog.pg_constraint k
JOIN pg_catalog.pg_class c ON c.oid = k.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE k.contype = 'f' AND k.conparentid = 0 AND n.nspname = 'public' AND c.relkind IN ('r', 'p') \gset
SELECT
  coalesce(pg_catalog.string_agg(DISTINCT pg_catalog.format('ALTER TABLE %s DISABLE TRIGGER USER;', t.tgrelid::pg_catalog.regclass), E'\n'), '') AS disable_triggers,
  coalesce(pg_catalog.string_agg(pg_catalog.format('ALTER TABLE %s %s TRIGGER %I;', t.tgrelid::pg_catalog.regclass,
    CASE t.tgenabled WHEN 'O' THEN 'ENABLE' WHEN 'A' THEN 'ENABLE ALWAYS' WHEN 'R' THEN 'ENABLE REPLICA' ELSE 'DISABLE' END, t.tgname), E'\n' ORDER BY t.oid), '') AS restore_triggers
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal AND n.nspname = 'public' AND c.relkind IN ('r', 'p') \gset
:drop_foreign_keys
:disable_triggers
\ir rows.sql
:restore_triggers
:add_foreign_keys
`;

/**
 * The export's rows, restored into the schema as it stands, in one transaction (LOAD_ROWS): a failure leaves the
 * tables as they were (empty), with every foreign key and trigger as it was. Every row comes back exactly as dumped,
 * timestamps included. The plain SQL sits in the run's owner-only folder only while psql reads it.
 */
async function restoreRows(target: Target, opened: string, pgpassFile: string): Promise<void> {
  const pg = pgConnection(target.database, pgpassFile);
  const folder = path.dirname(opened);
  const rows = path.join(folder, "rows.sql");
  const load = path.join(folder, "load-rows.sql");
  try {
    await runTool("pg_restore", ["--data-only", "--no-owner", "--no-acl", "--file", rows, path.join(opened, DUMP)], {
      env: pg.env,
    });
    writeFileSync(load, LOAD_ROWS, { mode: 0o600 });
    await runTool(
      "psql",
      [
        ...pg.args,
        "--dbname",
        target.database.database,
        "-X",
        "-q",
        "-v",
        "ON_ERROR_STOP=1",
        "--single-transaction",
        "-c",
        "SET LOCAL lock_timeout = '10s'",
        "-f",
        load,
      ],
      { env: pg.env },
    );
  } catch (error) {
    throw new Error(
      `The export's rows didn't restore and were rolled back: every table in public is empty, and every foreign key and trigger is as it was. Run restore again once what psql said is fixed. ${(error as Error).message}`,
    );
  } finally {
    rmSync(rows, { force: true });
    rmSync(load, { force: true });
  }
}

export type Rollback = Readonly<{
  target: Target;
  manifest: Manifest;
  /** The opened archive: manifest.json, public.dump and files/<object path>, in the run's owner-only folder. */
  opened: string;
  pgpassFile: string;
  print: (line: string) => void;
}>;

/** Empties the target, restores the export into it and checks it. Gives back what doesn't match; a throw is a failure. */
export async function rollBack({ target, manifest, opened, pgpassFile, print }: Rollback): Promise<string[]> {
  const before = await emptyTables(target.database);
  print(`Emptied ${Object.keys(before).length} tables in public (${totalRows(before)} rows) in one transaction.`);
  const bucket = target.bucket!;
  const emptied = await emptyBucket(bucket);
  if (emptied.left)
    return [...emptied.failures, `${emptied.left} files are still in ${bucket.description}. Run restore again.`];
  print(`Removed ${emptied.removed} files from ${bucket.description}.`);
  await restoreRows(target, opened, pgpassFile);
  print("Restored the export's rows into the schema as it stands.");
  for (const file of manifest.files)
    await bucket.write(file.path, readFileSync(path.join(opened, FILES, file.path)), file.contentType);
  print(`Uploaded ${manifest.files.length} files under their paths and content types.`);
  return checkAgainstManifest({ target, manifest });
}
