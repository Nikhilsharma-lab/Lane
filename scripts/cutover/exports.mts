// An export and its manifest (#410 "export"): where exports live, what the manifest holds, and how a database and a
// bucket are compared with it (rehearse and check-writes now; restore and its drill in #413).
//
// <working folder>/<environment>/lane-<environment>-<UTC time>/
//   lane-<environment>-<UTC time>.tar.gpg   the encrypted archive: manifest.json, public.dump, files/<object path>
//   manifest.json                           the same manifest, plus the archive's own SHA256 (written last)
// The manifest holds counts, timestamps, object paths (IDs, never file names, in Lane) and checksums: no row data.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { StoredObject } from "./bucket.mts";
import { publicTable, publicTables, type Sql } from "./database.mts";
import type { Environment } from "./environments.mts";

export const MANIFEST = "manifest.json";
export const DUMP = "public.dump";
export const FILES = "files";
export const KEEP_DAYS = 28;

export type TableSummary = Readonly<{
  rows: number;
  /** Newest created_at, as Postgres prints it in UTC; null when the table is empty. Absent without the column. */
  newestCreatedAt?: string | null;
  newestUpdatedAt?: string | null;
}>;

export type ExportedFile = Readonly<StoredObject & { sha256: string }>;

export type Manifest = Readonly<{
  format: "lane-cutover-export/1";
  environment: Environment;
  takenAt: string;
  /** The day the export must be deleted (#345 Q3, #333 Q9): 28 days after it was taken. */
  deleteBy: string;
  latestMigration: string | null;
  tables: Readonly<Record<string, TableSummary>>;
  files: readonly ExportedFile[];
  dump: Readonly<{ file: typeof DUMP; sha256: string; bytes: number }>;
}>;

/** The manifest beside the archive: the one inside it, plus the archive's own checksum. */
export type ExportRecord = Manifest & Readonly<{ archive: Readonly<{ file: string; sha256: string; bytes: number }> }>;

export type FoundExport = Readonly<{ name: string; folder: string; record: ExportRecord }>;

/** Each table's rows, from a manifest's tables. */
export function rowsPerTable(tables: Manifest["tables"]): Record<string, number> {
  return Object.fromEntries(Object.entries(tables).map(([table, summary]) => [table, summary.rows]));
}

export function exportName(environment: Environment, takenAt: Date): string {
  return `lane-${environment}-${takenAt.toISOString().replace(/[:.]/g, "-")}`;
}

export function deleteBy(takenAt: Date): string {
  return new Date(takenAt.getTime() + KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
}

/** The newest complete export of an environment: one whose manifest beside the archive was written. */
export function latestExport(workingFolder: string, environment: Environment): FoundExport | undefined {
  const parent = path.join(workingFolder, environment);
  if (!existsSync(parent)) return undefined;
  const pattern = new RegExp(`^lane-${environment}-\\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\d-\\d\\d-\\d{3}Z$`);
  for (const name of readdirSync(parent)
    .filter((entry) => pattern.test(entry))
    .sort()
    .reverse()) {
    const folder = path.join(parent, name);
    try {
      const record = JSON.parse(readFileSync(path.join(folder, MANIFEST), "utf8")) as ExportRecord;
      if (record.archive?.sha256) return { name, folder, record };
    } catch {}
  }
  return undefined;
}

/** A file's SHA256, read in chunks so a large archive or dump isn't held in memory. */
export async function fileSha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Writes JSON so that a reader sees the whole file or none of it. */
export function writeJsonOnce(file: string, value: unknown): void {
  writeFileSync(`${file}.partial`, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${file}.partial`, file);
}

/**
 * Every base table in `public`, from the same catalog list `empty` truncates (database.mts `publicTables`): its rows
 * and newest created_at and updated_at where it has them. A table the connected role can't read fails loudly rather
 * than drop out. Run inside a transaction: it sets the time zone and date style for that transaction only.
 */
export async function readTables(sql: Sql): Promise<Record<string, TableSummary>> {
  await sql`set local timezone to 'UTC'`;
  await sql`set local datestyle to 'ISO'`;
  const timestamps = await sql<{ table: string; column: string }[]>`
    select c.relname as table, a.attname as column
    from pg_catalog.pg_attribute a
    join pg_catalog.pg_class c on c.oid = a.attrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
      and a.attname in ('created_at', 'updated_at')`;
  const has = (table: string, column: string) => timestamps.some((row) => row.table === table && row.column === column);
  const summaries: Record<string, TableSummary> = {};
  for (const name of await publicTables(sql)) {
    const created = has(name, "created_at");
    const updated = has(name, "updated_at");
    const columns = [
      "count(*)::bigint as rows",
      created && "max(created_at)::text as created",
      updated && "max(updated_at)::text as updated",
    ].filter(Boolean);
    const [row] = await sql.unsafe(`select ${columns.join(", ")} from ${publicTable(name)}`);
    summaries[name] = {
      rows: Number(row.rows),
      ...(created ? { newestCreatedAt: row.created } : {}),
      ...(updated ? { newestUpdatedAt: row.updated } : {}),
    };
  }
  return summaries;
}

const LISTED = 10;

/**
 * How `now` differs from the export's tables, one line per difference. A table the export doesn't have is a
 * difference only if it holds rows: 0055 adds empty tables between the export and the writes check.
 */
export function tableDifferences(exported: Manifest["tables"], now: Readonly<Record<string, TableSummary>>): string[] {
  const differences: string[] = [];
  for (const [table, then] of Object.entries(exported)) {
    const current = now[table];
    if (!current) {
      differences.push(`${table}: in the export, missing now`);
      continue;
    }
    if (current.rows !== then.rows) differences.push(`${table}: ${then.rows} rows in the export, ${current.rows} now`);
    for (const [key, column] of [
      ["newestCreatedAt", "created_at"],
      ["newestUpdatedAt", "updated_at"],
    ] as const) {
      if (key in then && then[key] !== current[key])
        differences.push(
          `${table}: newest ${column} ${then[key] ?? "none"} in the export, ${current[key] ?? "none"} now`,
        );
    }
  }
  for (const [table, current] of Object.entries(now)) {
    if (!(table in exported) && current.rows > 0)
      differences.push(`${table}: not in the export, ${current.rows} rows now`);
  }
  return differences;
}

/**
 * How a bucket's objects differ from the export's files: which paths are missing or extra and, unless `pathsOnly`,
 * each file's size and type, and its checksum when `now` carries one. Lane's object paths are new IDs, never reused,
 * so the writes check compares paths only and needs no download.
 */
export function fileDifferences(
  exported: readonly ExportedFile[],
  now: ReadonlyArray<StoredObject & { sha256?: string }>,
  pathsOnly = false,
): string[] {
  const differences: string[] = [];
  const current = new Map(now.map((object) => [object.path, object]));
  const then = new Map(exported.map((file) => [file.path, file]));
  if (now.length !== exported.length) differences.push(`${exported.length} files in the export, ${now.length} now`);
  const missing = exported.filter((file) => !current.has(file.path)).map((file) => file.path);
  const extra = now.filter((object) => !then.has(object.path)).map((object) => object.path);
  const changed = exported.flatMap((file) => {
    const object = current.get(file.path);
    if (!object || pathsOnly) return [];
    const what = [
      object.size !== file.size && `size ${file.size} in the export, ${object.size} now`,
      object.sha256 !== undefined && object.sha256 !== file.sha256 && "a different SHA256",
      object.contentType !== file.contentType && `type ${file.contentType} in the export, ${object.contentType} now`,
    ].filter(Boolean);
    return what.length ? [`${file.path}: ${what.join(", ")}`] : [];
  });
  const list = (label: string, paths: string[]) =>
    paths.length
      ? [
          `${label}: ${paths.slice(0, LISTED).join(", ")}${paths.length > LISTED ? ` and ${paths.length - LISTED} more` : ""}`,
        ]
      : [];
  return [
    ...differences,
    ...list("missing now", missing),
    ...list("not in the export", extra),
    ...changed.slice(0, LISTED),
  ];
}
