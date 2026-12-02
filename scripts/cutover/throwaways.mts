// Throwaway local databases: a rehearsal's copy, and the kit tests' scratch databases. Each is dropped by its exact
// name only, never found by a pattern (docs/operations/local-test-databases.md). Its name is recorded, before it is
// created, as one file in a record folder, so that when the process that made it is killed outright, a later run
// finds that exact name and drops it once the process is gone. A database nobody recorded is never touched.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REHEARSAL_PREFIX } from "./environments.mts";
import { alive } from "./secrets.mts";

export type Throwaway = Readonly<{ database: string; pid: number; host: string; port: number }>;

const THROWAWAY_NAME = new RegExp(`^${REHEARSAL_PREFIX}[a-z0-9_]+$`);

/** Records a throwaway database about to be made by this process on `server`. */
export function recordThrowaway(
  folder: string,
  database: string,
  server: Readonly<{ host: string; port: number }>,
): void {
  if (!THROWAWAY_NAME.test(database))
    throw new Error(`${database} isn't a throwaway database name (${REHEARSAL_PREFIX}…).`);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const entry: Throwaway = { database, pid: process.pid, host: server.host, port: server.port };
  writeFileSync(path.join(folder, `${database}.json`), JSON.stringify(entry), { mode: 0o600 });
}

/** Forgets a throwaway database once it is dropped. */
export function forgetThrowaway(folder: string, database: string): void {
  rmSync(path.join(folder, `${database}.json`), { force: true });
}

/** The throwaways recorded on `server` whose process no longer runs: theirs to drop, by these exact names. */
export function leftThrowaways(folder: string, server: Readonly<{ host: string; port: number }>): Throwaway[] {
  let files: string[];
  try {
    files = readdirSync(folder).filter((file) => file.endsWith(".json"));
  } catch {
    return [];
  }
  const left: Throwaway[] = [];
  for (const file of files) {
    let entry: Throwaway;
    try {
      entry = JSON.parse(readFileSync(path.join(folder, file), "utf8"));
    } catch {
      continue;
    }
    const named = THROWAWAY_NAME.test(entry.database) && file === `${entry.database}.json`;
    if (named && entry.host === server.host && entry.port === server.port && !alive(entry.pid)) left.push(entry);
  }
  return left;
}
